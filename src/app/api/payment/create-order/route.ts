import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  createCashfreeOrder,
  fetchCashfreeOrder,
  generateCashfreeOrderId,
  getEffectiveCheckoutAmount,
  isAuthorizedLiveTester,
} from "@/lib/cashfree";
import { getPublicPaymentGatewayConfig } from "@/lib/payment-gateway";
import { getEffectivePricingConfig } from "@/lib/pricing";
import {
  attachCheckoutSessionCookie,
  getCheckoutSessionFromRequest,
} from "@/lib/checkout-session";
import { verifyOrderWithCashfree } from "@/lib/payment-reconcile";
import { SUCCESS_PAYMENT_STATUSES } from "@/lib/payment-status";
import { db } from "@/lib/db";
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
  try {
    const body = await request.json().catch(() => ({}));
    const requestedCheckoutId =
      typeof body?.checkoutId === "string" ? body.checkoutId.trim() : "";
    const requestedStudentId =
      typeof body?.studentId === "string" ? body.studentId.trim() : "";
    const requestedOrderId =
      typeof body?.orderId === "string" ? body.orderId.trim() : "";
    const forceNewOrder = Boolean(body?.retry);

    const gatewayConfig = await getPublicPaymentGatewayConfig();
    if (!gatewayConfig.cashfreeEnabled && !requestedOrderId) {
      return NextResponse.json(
        {
          error: "Cashfree payment gateway is currently disabled. Please use the active QR payment gateway.",
          gatewayChanged: true,
          gatewayConfig,
        },
        { status: 403 }
      );
    }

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

    let resolvedCheckoutId: string | undefined = checkoutSession.checkoutId;
    let resolvedStudentId: string | undefined = checkoutSession.studentId;

    if (requestedOrderId) {
      const pendingOrder = await db.pendingCashfreeOrder.findUnique({
        where: { cashfree_order_id: requestedOrderId },
        select: { checkout_id: true },
      });

      if (pendingOrder) {
        const ownsDraft =
          checkoutSession.checkoutId === pendingOrder.checkout_id ||
          checkoutSession.orderIds.includes(requestedOrderId);
        if (!ownsDraft) {
          return NextResponse.json(
            { error: "Unauthorized access to this payment order." },
            { status: 403 }
          );
        }
        resolvedCheckoutId = pendingOrder.checkout_id;
        resolvedStudentId = undefined;
      } else {
        const existingOrder = await db.payment.findFirst({
          where: { cashfree_order_id: requestedOrderId },
          select: { student_id: true },
        });
        if (
          !existingOrder ||
          (checkoutSession.studentId !== existingOrder.student_id &&
            !checkoutSession.orderIds.includes(requestedOrderId))
        ) {
          return NextResponse.json(
            { error: "Unauthorized access to this payment order." },
            { status: 403 }
          );
        }
        resolvedStudentId = existingOrder.student_id;
        resolvedCheckoutId = undefined;
      }
    } else if (requestedCheckoutId) {
      if (checkoutSession.checkoutId !== requestedCheckoutId) {
        return NextResponse.json(
          { error: "Unauthorized access to this registration checkout." },
          { status: 403 }
        );
      }
      resolvedCheckoutId = requestedCheckoutId;
      resolvedStudentId = undefined;
    } else if (requestedStudentId) {
      if (checkoutSession.studentId !== requestedStudentId) {
        return NextResponse.json(
          { error: "Unauthorized access to this student registration." },
          { status: 403 }
        );
      }
      resolvedStudentId = requestedStudentId;
      resolvedCheckoutId = undefined;
    }

    const { amount: testOrEnvAmount, isTestPayment } =
      getEffectiveCheckoutAmount();
    const pricing = await getEffectivePricingConfig();
    const authoritativeAmount = isTestPayment
      ? testOrEnvAmount
      : pricing.finalPayableAmount;

    // =========================================================================
    // PATH A: Temporary PendingRegistrationCheckout (zero permanent Student yet)
    // =========================================================================
    if (resolvedCheckoutId) {
      const draft = await db.pendingRegistrationCheckout.findUnique({
        where: { id: resolvedCheckoutId },
        include: {
          orders: {
            orderBy: { created_at: "desc" },
          },
        },
      });

      if (!draft) {
        return NextResponse.json(
          { error: "Registration checkout session not found or expired." },
          { status: 404 }
        );
      }

      if (draft.materialized_student_id) {
        const paidOrder = draft.orders.find((o) =>
          SUCCESS_PAYMENT_STATUSES.includes(o.status)
        );
        return NextResponse.json(
          {
            error: "Payment for this registration has already been completed.",
            alreadyCompleted: true,
            recoveredOrderId: paidOrder?.cashfree_order_id,
          },
          { status: 409 }
        );
      }

      if (isTestPayment) {
        const adminSession = await getAdminSession();
        const authorizedTester = isAuthorizedLiveTester({
          studentEmail: draft.email,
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

      // Check existing orders on this draft to recover delayed payments OR reuse active session
      for (const ord of draft.orders.slice(0, 3)) {
        try {
          const cfOrder = await fetchCashfreeOrder(ord.cashfree_order_id);
          const cfStatus = cfOrder.order_status?.toUpperCase();

          if (cfStatus === "PAID") {
            const verified = await verifyOrderWithCashfree(ord.cashfree_order_id);
            if (verified.found && verified.materialized) {
              const res = NextResponse.json(
                {
                  error:
                    "Payment for this registration has already been completed.",
                  alreadyCompleted: true,
                  recoveredOrderId: ord.cashfree_order_id,
                },
                { status: 409 }
              );
              await attachCheckoutSessionCookie(
                res,
                request,
                { checkoutId: draft.id, studentId: verified.student.id },
                ord.cashfree_order_id
              );
              return res;
            }
          }

          if (
            !forceNewOrder &&
            ord.status === "Pending" &&
            cfStatus === "ACTIVE" &&
            ord.is_test_payment === isTestPayment &&
            Math.abs(Number(ord.amount) - authoritativeAmount) <= 0.01
          ) {
            const response = NextResponse.json({
              orderId: ord.cashfree_order_id,
              paymentSessionId: ord.payment_session_id,
              amount: authoritativeAmount,
              currency: "INR",
              isTestPayment,
              reused: true,
            });
            await attachCheckoutSessionCookie(
              response,
              request,
              { checkoutId: draft.id },
              ord.cashfree_order_id
            );
            return response;
          }
        } catch (err) {
          console.warn("Pending Cashfree order check warning:", err);
        }
      }

      // Ensure FCFS seat capacity & acquire/refresh temporary seat hold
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
          undefined,
          draft.id
        );

        if (otherOccupied.confirmedCount >= snapshot.cycle.max_limit) {
          return {
            allowed: false as const,
            error: `All ${snapshot.cycle.max_limit} seats for the current training batch have been filled. Payment cannot be initiated.`,
          };
        }

        if (
          !isTestPayment &&
          otherOccupied.confirmedCount + otherOccupied.activeHoldCount >=
            snapshot.cycle.max_limit
        ) {
          return {
            allowed: false as const,
            error:
              "The remaining seat is temporarily reserved by another applicant completing checkout. Please try again shortly if the payment is not completed.",
          };
        }

        await tx.pendingRegistrationCheckout.update({
          where: { id: draft.id },
          data: {
            cycle_id: snapshot.cycle.id,
            status: "PROCESSING",
            seat_reserved_until: isTestPayment
              ? null
              : getReservationExpiryDate(now),
            expires_at: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          },
        });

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
          customerId: draft.id,
          customerName: draft.student_name,
          customerEmail: draft.email,
          customerPhone: draft.mobile,
          requestOrigin: origin,
        });
      } catch (cfError) {
        await runCycleTransaction(async (tx) => {
          await tx.pendingRegistrationCheckout.update({
            where: { id: draft.id },
            data: { status: "FAILED", seat_reserved_until: null },
          });
          await reconcileCycleStateTx(tx, new Date());
        }).catch(() => {});
        throw cfError;
      }

      await db.pendingCashfreeOrder.create({
        data: {
          checkout_id: draft.id,
          cashfree_order_id: cfOrder.order_id,
          payment_session_id: cfOrder.payment_session_id,
          amount: authoritativeAmount,
          original_price: pricing.originalPrice,
          discounted_price: pricing.discountedPrice,
          discount_percentage: pricing.discountPercentage,
          marketing_label: pricing.discountEnabled ? pricing.marketingLabel : null,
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
        { checkoutId: draft.id },
        cfOrder.order_id
      );
      return response;
    }

    // =========================================================================
    // PATH B: Existing Permanent Student Retry Fallback (backward-compatible)
    // =========================================================================
    if (!resolvedStudentId) {
      return NextResponse.json(
        { error: "Missing checkout or student reference." },
        { status: 400 }
      );
    }

    const student = await db.student.findUnique({
      where: { id: resolvedStudentId },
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
          if (verified.found && verified.materialized) {
            return NextResponse.json(
              {
                error:
                  "Payment for this registration has already been completed.",
                alreadyCompleted: true,
                recoveredOrderId: latestPending.cashfree_order_id,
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
            { studentId: student.id },
            latestPending.cashfree_order_id
          );
          return response;
        }
      } catch (err) {
        console.warn("Pending Cashfree order check warning:", err);
      }
    }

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

      if (otherOccupied.confirmedCount >= snapshot.cycle.max_limit) {
        return {
          allowed: false as const,
          error: `All ${snapshot.cycle.max_limit} seats for the current training batch have been filled. Payment cannot be initiated.`,
        };
      }

      if (
        !isTestPayment &&
        otherOccupied.confirmedCount + otherOccupied.activeHoldCount >=
          snapshot.cycle.max_limit
      ) {
        return {
          allowed: false as const,
          error:
            "The remaining seat is temporarily reserved by another applicant completing checkout. Please try again shortly if the payment is not completed.",
        };
      }

      await tx.student.update({
        where: { id: student.id },
        data: {
          cycle_id: student.cycle_id ?? snapshot.cycle.id,
          seat_reserved_until: isTestPayment ? null : getReservationExpiryDate(now),
        },
      });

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
      await runCycleTransaction(async (tx) => {
        await tx.student.update({
          where: { id: student.id },
          data: { seat_reserved_until: null },
        });
        await reconcileCycleStateTx(tx, new Date());
      }).catch(() => {});
      throw cfError;
    }

    await db.payment.create({
      data: {
        student_id: student.id,
        payment_channel: "CASHFREE",
        cashfree_order_id: cfOrder.order_id,
        payment_session_id: cfOrder.payment_session_id,
        amount: authoritativeAmount,
        original_price: pricing.originalPrice,
        discounted_price: pricing.discountedPrice,
        discount_percentage: pricing.discountPercentage,
        marketing_label: pricing.discountEnabled ? pricing.marketingLabel : null,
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
      { studentId: student.id },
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
