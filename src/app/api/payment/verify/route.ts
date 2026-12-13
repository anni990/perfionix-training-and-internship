import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getCheckoutSessionFromRequest } from "@/lib/checkout-session";
import { verifyOrderWithCashfree } from "@/lib/payment-reconcile";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const orderId = typeof body?.orderId === "string" ? body.orderId.trim() : "";

    if (!orderId) {
      return NextResponse.json(
        { error: "Order ID is required." },
        { status: 400 }
      );
    }

    const result = await verifyOrderWithCashfree(orderId);
    if (!result.found) {
      return NextResponse.json(
        { error: "Payment order not found." },
        { status: 404 }
      );
    }

    const [checkoutSession, adminSession] = await Promise.all([
      getCheckoutSessionFromRequest(request),
      getAdminSession(),
    ]);

    const isOwner =
      Boolean(adminSession) ||
      Boolean(
        checkoutSession &&
          (checkoutSession.studentId === result.student.id ||
            checkoutSession.orderIds.includes(orderId))
      );

    if (!isOwner) {
      // Never expose another student's name, amount, or transaction ID
      return NextResponse.json({
        authorized: false,
        orderId,
        status: result.payment.status,
        registrationStatus: result.student.registration_status,
      });
    }

    return NextResponse.json({
      authorized: true,
      orderId: result.payment.cashfree_order_id ?? orderId,
      status: result.payment.status,
      registrationStatus: result.student.registration_status,
      isTestPayment: result.payment.is_test_payment,
      studentName: result.student.student_name,
      amount: Number(result.payment.amount),
      currency: result.payment.currency,
      transactionId: result.payment.cashfree_payment_id,
      paymentMethod: result.payment.payment_method,
      completedAt: result.payment.completed_at,
      failureReason: result.payment.failure_reason,
    });
  } catch (error) {
    console.error("Verify payment error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Unable to verify payment status right now.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
