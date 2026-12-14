import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { SUCCESS_PAYMENT_STATUSES } from "@/lib/payment-status";
import { prisma } from "@/lib/prisma";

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
        { error: "Action must be 'verify' (or 'approve') or 'reject'." },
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
      existing.payment_channel === "CASHFREE" &&
      !existing.screenshot_url
    ) {
      return NextResponse.json(
        {
          error:
            "Cashfree gateway payments cannot be manually verified or rejected.",
        },
        { status: 400 }
      );
    }

    const now = new Date();

    const updated = await prisma.$transaction(async (tx) => {
      if (action === "verify") {
        await tx.student.update({
          where: { id: existing.student_id },
          data: { registration_status: "Confirmed" },
        });

        return tx.payment.update({
          where: { id },
          data: {
            status: "VERIFIED",
            verified_at: now,
            completed_at: now,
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
                registration_status: true,
              },
            },
          },
        });
      }

      const otherVerified = await tx.payment.findFirst({
        where: {
          student_id: existing.student_id,
          id: { not: id },
          is_test_payment: false,
          status: { in: SUCCESS_PAYMENT_STATUSES },
        },
        select: { id: true },
      });

      if (!otherVerified) {
        await tx.student.update({
          where: { id: existing.student_id },
          data: { registration_status: "Failed" },
        });
      }

      return tx.payment.update({
        where: { id },
        data: {
          status: "REJECTED",
          verified_at: null,
          verified_by: session.email,
          reject_reason: rejectReason || "Rejected during admin verification.",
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
              registration_status: true,
            },
          },
        },
      });
    });

    return NextResponse.json({
      payment: {
        ...updated,
        amount: Number(updated.amount),
      },
    });
  } catch (error) {
    console.error("Update payment error:", error);
    return NextResponse.json(
      { error: "Unable to update payment status." },
      { status: 500 }
    );
  }
}
