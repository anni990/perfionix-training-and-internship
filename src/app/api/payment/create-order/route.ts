import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  createCashfreeOrder,
  fetchCashfreeOrder,
  generateCashfreeOrderId,
  getEffectiveCheckoutAmount,
  isAuthorizedLiveTester,
  isCashfreePaymentEnabled,
} from "@/lib/cashfree";
import {
  attachCheckoutSessionCookie,
  getCheckoutSessionFromRequest,
} from "@/lib/checkout-session";
import { verifyOrderWithCashfree } from "@/lib/payment-reconcile";
import { SUCCESS_PAYMENT_STATUSES } from "@/lib/payment-status";
import { prisma } from "@/lib/prisma";
import {
  countOccupiedSeatsInCycle,
  getReservationExpiryDate,
  reconcileCycleStateTx,
  runCycleTransaction,
} from "@/lib/registration-cycles";
import {
  validateRegistrationFields,
  type RegistrationPayload,
} from "@/lib/validation";

export async function POST(request: NextRequest) {
  if (!isCashfreePaymentEnabled()) {
    return NextResponse.json(
      { error: "Cashfree payment gateway is currently disabled." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const requestedStudentId =
      typeof body?.studentId === "string" ? body.studentId.trim() : "";
    const requestedOrderId =
      typeof body?.orderId === "string" ? body.orderId.trim() : "";
    const forceNewOrder = Boolean(body?.retry);

    const checkoutSession = await getCheckoutSessionFromRequest(request);
    if (!checkoutSession) {
      return NextResponse.json(
        {
          error:
            "Your registration session has expired. Please fill in your details and try again.",
        },
        { status: 401 }
      );
    }

    let targetStudentId = checkoutSession.studentId;

    if (requestedOrderId) {
      const existingOrder = await prisma.payment.findUnique({
        where: { cashfree_order_id: requestedOrderId },
        select: { student_id: true },
      });
      if (!existingOrder || existingOrder.student_id !== checkoutSession.studentId) {
        return NextResponse.json(
          { error: "Unauthorized access to this payment order." },
          { status: 403 }
        );
      }
      targetStudentId = existingOrder.student_id;
    } else if (requestedStudentId && requestedStudentId !== checkoutSession.studentId) {
      return NextResponse.json(
        { error: "Unauthorized access to this student registration." },
        { status: 403 }
      );
    }

    const student = await prisma.student.findUnique({
      where: { id: targetStudentId },
      include: {
        payments: {
          orderBy: { created_at: "desc" },
        },
      },
    });

    if (!student) {
      return NextResponse.json(
        { error: "Student registration not found." },
        { status: 404 }
      );
    }

    const regPayload: RegistrationPayload = {
      student_name: student.student_name,
      college_name: student.college_name,
      branch: student.branch,
      internship_course: student.internship_course ?? "",
      mobile: student.mobile,
      email: student.email,
      linkedin_url: student.linkedin_url ?? "",
      github_url: student.github_url ?? "",
      technical_skills: student.technical_skills,
    };
    const fieldErrors = validateRegistrationFields(regPayload, {
      allowEmptyInternshipCourse: student.internship_course === null,
      allowLegacyInternshipCourse: true,
    });
    if (Object.keys(fieldErrors).length > 0 || !student.resume_url) {
      return NextResponse.json(
        {
          error:
            Object.values(fieldErrors)[0] ||
            "Please complete all required registration fields and resume upload first.",
          fieldErrors,
        },
        { status: 400 }
      );
    }

    // Never create another order if already confirmed / paid full fee
    const alreadyPaid =
      student.registration_status === "Confirmed" ||
      student.payments.some(
        (p) =>
          !p.is_test_payment && SUCCESS_PAYMENT_STATUSES.includes(p.status)
      );

    if (alreadyPaid) {
      return NextResponse.json(
        { error: "Payment for this registration has already been completed." },
        { status: 409 }
      );
    }

    const { amount: authoritativeAmount, isTestPayment } =
      getEffectiveCheckoutAmount();

    if (isTestPayment) {
      const adminSession = await getAdminSession();
      const authorizedTester = isAuthorizedLiveTester({
        studentEmail: student.email,
        hasAdminSession: Boolean(adminSession),
      });
      if (!authorizedTester) {
        return NextResponse.json(
          {
            error:
              "Temporary live ₹1 payment testing is restricted to authorized testers. Sign in as admin or register with an authorized tester email.",
          },
          { status: 403 }
        );
      }
    }

    // Check latest pending Cashfree order so duplicate clicks reuse an active session safely
    const latestPending = student.payments.find(
      (p) =>
        p.status === "Pending" &&
        p.cashfree_order_id &&
        p.payment_session_id
    );

    if (latestPending?.cashfree_order_id && latestPending.payment_session_id) {
      try {
        const cfOrder = await fetchCashfreeOrder(latestPending.cashfree_order_id);
        const cfStatus = cfOrder.order_status?.toUpperCase();

        if (cfStatus === "PAID") {
          const verified = await verifyOrderWithCashfree(
            latestPending.cashfree_order_id
          );
          if (
            verified.found &&
            verified.student.registration_status === "Confirmed"
          ) {
            return NextResponse.json(
              {
                error:
                  "Payment for this registration has already been completed.",
              },
              { status: 409 }
            );
          }
        }

        if (
          !forceNewOrder &&
          cfStatus === "ACTIVE" &&
          latestPending.is_test_payment === isTestPayment &&
          Math.abs(Number(latestPending.amount) - authoritativeAmount) <= 0.01
        ) {
          const response = NextResponse.json({
            orderId: latestPending.cashfree_order_id,
            paymentSessionId: latestPending.payment_session_id,
            amount: authoritativeAmount,
            currency: "INR",
            isTestPayment,
            reused: true,
          });
          await attachCheckoutSessionCookie(
            response,
            request,
            student.id,
            latestPending.cashfree_order_id
          );
          return response;
        }
      } catch (err) {
        console.warn("Pending Cashfree order check warning:", err);
      }
    }

    // Ensure active cycle has an open / reserved seat before creating a new Cashfree order
    const seatCheck = await runCycleTransaction(async (tx) => {
      const now = new Date();
      const snapshot = await reconcileCycleStateTx(tx, now);

      if (snapshot.cycle.manually_closed) {
        return {
          allowed: false as const,
          error: "Registration is currently closed.",
        };
      }

      const otherOccupied = await countOccupiedSeatsInCycle(
        tx,
        snapshot.cycle.id,
        now,
        student.id
      );

      if (otherOccupied.occupiedCount >= snapshot.cycle.max_limit) {
        return {
          allowed: false as const,
          error: `All ${snapshot.cycle.max_limit} seats for the current training batch have been filled. Payment cannot be initiated.`,
        };
      }

      await tx.student.update({
        where: { id: student.id },
        data: {
          cycle_id: student.cycle_id ?? snapshot.cycle.id,
          seat_reserved_until: isTestPayment ? null : getReservationExpiryDate(now),
        },
      });

      if (!isTestPayment && otherOccupied.occupiedCount + 1 >= snapshot.cycle.max_limit) {
        await tx.registrationCycle.update({
          where: { id: snapshot.cycle.id },
          data: {
            is_open: false,
            closed_at: snapshot.cycle.closed_at ?? now,
          },
        });
      }

      return { allowed: true as const };
    });

    if (!seatCheck.allowed) {
      return NextResponse.json({ error: seatCheck.error }, { status: 409 });
    }

    const orderId = generateCashfreeOrderId();
    const origin = request.nextUrl.origin;

    let cfOrder;
    try {
      cfOrder = await createCashfreeOrder({
        orderId,
        amount: authoritativeAmount,
        customerId: student.id,
        customerName: student.student_name,
        customerEmail: student.email,
        customerPhone: student.mobile,
        requestOrigin: origin,
      });
    } catch (cfError) {
      // Release temporary reservation immediately if Cashfree order creation fails
      await runCycleTransaction(async (tx) => {
        await tx.student.update({
          where: { id: student.id },
          data: { seat_reserved_until: null },
        });
        await reconcileCycleStateTx(tx, new Date());
      }).catch(() => {});
      throw cfError;
    }

    await prisma.payment.create({
      data: {
        student_id: student.id,
        payment_channel: "CASHFREE",
        cashfree_order_id: cfOrder.order_id,
        payment_session_id: cfOrder.payment_session_id,
        amount: authoritativeAmount,
        currency: "INR",
        status: "Pending",
        is_test_payment: isTestPayment,
      },
    });

    const response = NextResponse.json(
      {
        orderId: cfOrder.order_id,
        paymentSessionId: cfOrder.payment_session_id,
        amount: authoritativeAmount,
        currency: "INR",
        isTestPayment,
        reused: false,
      },
      { status: 201 }
    );
    await attachCheckoutSessionCookie(
      response,
      request,
      student.id,
      cfOrder.order_id
    );
    return response;
  } catch (error) {
    console.error("Create Cashfree order error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Unable to initiate Cashfree payment right now.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
