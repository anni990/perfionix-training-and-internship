import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { buildPaymentVerificationNotificationEvent } from "@/lib/notification-templates";
import { isConfirmedPaymentStatus } from "@/lib/payment-status";
import { prisma } from "@/lib/prisma";
import { reconcileCycleStateTx, runCycleTransaction } from "@/lib/registration-cycles";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Payment ID is required." }, { status: 400 });
  }

  try {
    const body = await request.json();
    const rawAction = String(body?.action ?? "").trim().toLowerCase();
    const action =
      rawAction === "approve" || rawAction === "verify"
        ? "verify"
        : rawAction === "reject"
          ? "reject"
          : null;

    const rejectReason =
      typeof body?.reject_reason === "string" ? body.reject_reason.trim() : null;

    if (!action) {
      return NextResponse.json(
        { error: "Action must be 'approve' (or 'verify') or 'reject'." },
        { status: 400 }
      );
    }

    if (action === "reject" && (!rejectReason || rejectReason.length < 3)) {
      return NextResponse.json(
        { error: "Please provide a clear rejection reason (minimum 3 characters)." },
        { status: 400 }
      );
    }

    const existing = await prisma.payment.findUnique({
      where: { id },
      include: { student: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Payment not found." }, { status: 404 });
    }

    if (
      action === "verify" &&
      existing.payment_channel === "CASHFREE" &&
      !existing.screenshot_url &&
      !isConfirmedPaymentStatus(existing.status)
    ) {
      return NextResponse.json(
        {
          error:
            "Cannot approve an unpaid Cashfree order. Wait for Cashfree transaction completion first.",
        },
        { status: 400 }
      );
    }

    if (action === "verify" && existing.verification_status === "APPROVED") {
      return NextResponse.json(
        { error: "This payment has already been approved." },
        { status: 409 }
      );
    }

    if (action === "reject" && existing.verification_status === "REJECTED") {
      return NextResponse.json(
        { error: "This payment has already been rejected." },
        { status: 409 }
      );
    }

    const now = new Date();
    const appOrigin =
      process.env.APP_URL?.trim().replace(/\/$/, "") ||
      request.nextUrl.origin;
    const loginUrl = `${appOrigin}/student/login`;

    const result = await runCycleTransaction(async (tx) => {
      if (action === "verify") {
        await tx.student.update({
          where: { id: existing.student_id },
          data: {
            registration_status: existing.is_test_payment
              ? existing.student.registration_status
              : "Confirmed",
            seat_reserved_until: null,
          },
        });

        const updatedPayment = await tx.payment.update({
          where: { id },
          data: {
            status:
              existing.payment_channel === "CASHFREE" && !existing.screenshot_url
                ? existing.status
                : "VERIFIED",
            verification_status: "APPROVED",
            approved_at: now,
            rejected_at: null,
            verified_at: now,
            completed_at: existing.completed_at ?? now,
            verified_by: session.email,
            reject_reason: null,
            failure_reason: null,
          },
          include: {
            student: {
              select: {
                id: true,
                student_name: true,
                email: true,
                mobile: true,
                college_name: true,
                branch: true,
                internship_course: true,
                registration_status: true,
                created_at: true,
              },
            },
          },
        });

        await tx.paymentVerificationLog.create({
          data: {
            payment_id: existing.id,
            student_id: existing.student_id,
            action: "APPROVED",
            previous_status: existing.verification_status,
            new_status: "APPROVED",
            admin_email: session.email,
            reason: "Approved during admin verification.",
          },
        });

        const notificationData = buildPaymentVerificationNotificationEvent({
          studentId: existing.student_id,
          paymentId: existing.id,
          studentName: existing.student.student_name,
          studentEmail: existing.student.email,
          courseName: existing.student.internship_course || "AI/ML",
          amount: Number(existing.amount),
          verificationStatus: "APPROVED",
          loginUrl,
        });

        const notificationEvent = await tx.notificationEvent.create({
          data: notificationData,
          select: {
            id: true,
            event_type: true,
            status: true,
            created_at: true,
          },
        });

        if (existing.student.cycle_id) {
          await reconcileCycleStateTx(tx, now);
        }

        return { updatedPayment, notificationEvent };
      }

      const otherApproved = await tx.payment.findFirst({
        where: {
          student_id: existing.student_id,
          id: { not: id },
          is_test_payment: false,
          verification_status: "APPROVED",
        },
        select: { id: true },
      });

      if (!otherApproved) {
        await tx.student.update({
          where: { id: existing.student_id },
          data: {
            registration_status: "Failed",
            seat_reserved_until: null,
          },
        });
      }

      const updatedPayment = await tx.payment.update({
        where: { id },
        data: {
          status:
            existing.payment_channel === "CASHFREE" && !existing.screenshot_url
              ? existing.status
              : "REJECTED",
          verification_status: "REJECTED",
          rejected_at: now,
          approved_at: null,
          verified_at: null,
          verified_by: session.email,
          reject_reason: rejectReason,
        },
        include: {
          student: {
            select: {
              id: true,
              student_name: true,
              email: true,
              mobile: true,
              college_name: true,
              branch: true,
              internship_course: true,
              registration_status: true,
              created_at: true,
            },
          },
        },
      });

      await tx.paymentVerificationLog.create({
        data: {
          payment_id: existing.id,
          student_id: existing.student_id,
          action: "REJECTED",
          previous_status: existing.verification_status,
          new_status: "REJECTED",
          admin_email: session.email,
          reason: rejectReason,
        },
      });

      const notificationData = buildPaymentVerificationNotificationEvent({
        studentId: existing.student_id,
        paymentId: existing.id,
        studentName: existing.student.student_name,
        studentEmail: existing.student.email,
        courseName: existing.student.internship_course || "AI/ML",
        amount: Number(existing.amount),
        verificationStatus: "REJECTED",
        rejectionReason: rejectReason,
        loginUrl,
      });

      const notificationEvent = await tx.notificationEvent.create({
        data: notificationData,
        select: {
          id: true,
          event_type: true,
          status: true,
          created_at: true,
        },
      });

      if (existing.student.cycle_id) {
        await reconcileCycleStateTx(tx, now);
      }

      return { updatedPayment, notificationEvent };
    });

    return NextResponse.json({
      payment: {
        ...result.updatedPayment,
        amount: Number(result.updatedPayment.amount),
        notifications: [result.notificationEvent],
      },
      notificationPrepared: result.notificationEvent,
    });
  } catch (error) {
    console.error("Admin payment verification error:", error);
    return NextResponse.json(
      { error: "Failed to update payment verification status." },
      { status: 500 }
    );
  }
}
