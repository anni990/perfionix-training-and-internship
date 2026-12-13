import { NextRequest, NextResponse } from "next/server";
import {
  formatCashfreePaymentMethod,
  verifyCashfreeWebhookSignature,
} from "@/lib/cashfree";
import { reconcileCashfreePaymentInDb } from "@/lib/payment-reconcile";

interface CashfreeWebhookPayload {
  type?: string;
  event_time?: string;
  data?: {
    order?: {
      order_id?: string;
      order_amount?: number;
      order_currency?: string;
    };
    payment?: {
      cf_payment_id?: string | number;
      payment_status?: string;
      payment_amount?: number;
      payment_currency?: string;
      payment_message?: string | null;
      payment_time?: string | null;
      payment_completion_time?: string | null;
      payment_group?: string | null;
      payment_method?: Record<string, unknown> | null;
    };
    error_details?: {
      error_description?: string | null;
      error_reason?: string | null;
    } | null;
  };
}

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-webhook-signature");
    const timestamp = request.headers.get("x-webhook-timestamp");

    const validSignature = verifyCashfreeWebhookSignature({
      signature,
      timestamp,
      rawBody,
    });

    if (!validSignature) {
      return NextResponse.json(
        { error: "Invalid webhook signature." },
        { status: 401 }
      );
    }

    let payload: CashfreeWebhookPayload;
    try {
      payload = JSON.parse(rawBody) as CashfreeWebhookPayload;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON webhook payload." },
        { status: 400 }
      );
    }

    const orderId = payload?.data?.order?.order_id?.trim();
    if (!orderId) {
      return NextResponse.json(
        { error: "Missing order_id in webhook payload." },
        { status: 400 }
      );
    }

    const eventType = String(payload?.type || "").toUpperCase();
    const paymentObj = payload?.data?.payment;
    const rawPaymentStatus = String(paymentObj?.payment_status || "").toUpperCase();

    let targetStatus: "Success" | "Failed" | "Pending" = "Pending";
    if (
      eventType === "PAYMENT_SUCCESS_WEBHOOK" ||
      rawPaymentStatus === "SUCCESS"
    ) {
      targetStatus = "Success";
    } else if (
      eventType === "PAYMENT_FAILED_WEBHOOK" ||
      eventType === "PAYMENT_USER_DROPPED_WEBHOOK" ||
      rawPaymentStatus === "FAILED" ||
      rawPaymentStatus === "USER_DROPPED" ||
      rawPaymentStatus === "CANCELLED" ||
      rawPaymentStatus === "VOID"
    ) {
      targetStatus = "Failed";
    }

    const paymentMethod = formatCashfreePaymentMethod(
      paymentObj?.payment_group,
      paymentObj?.payment_method
    );

    const failureReason =
      targetStatus === "Failed"
        ? payload?.data?.error_details?.error_description ||
          paymentObj?.payment_message ||
          (eventType === "PAYMENT_USER_DROPPED_WEBHOOK" ||
          rawPaymentStatus === "USER_DROPPED"
            ? "Payment was cancelled by the user."
            : "Payment failed.")
        : null;

    const completedAt =
      targetStatus === "Success"
        ? paymentObj?.payment_completion_time
          ? new Date(paymentObj.payment_completion_time)
          : paymentObj?.payment_time
            ? new Date(paymentObj.payment_time)
            : payload.event_time
              ? new Date(payload.event_time)
              : new Date()
        : null;

    const result = await reconcileCashfreePaymentInDb({
      orderId,
      paymentStatus: targetStatus,
      cashfreePaymentId: paymentObj?.cf_payment_id
        ? String(paymentObj.cf_payment_id)
        : null,
      paymentAmount:
        typeof paymentObj?.payment_amount === "number"
          ? paymentObj.payment_amount
          : typeof payload?.data?.order?.order_amount === "number"
            ? payload.data.order.order_amount
            : null,
      paymentCurrency:
        paymentObj?.payment_currency ||
        payload?.data?.order?.order_currency ||
        null,
      paymentMethod,
      failureReason,
      completedAt,
    });

    if (!result.found) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      received: true,
      orderId,
      status: result.payment.status,
      alreadyFinalized: result.alreadyFinalized,
    });
  } catch (error) {
    console.error("Cashfree webhook processing error:", error);
    return NextResponse.json(
      { error: "Unable to process webhook." },
      { status: 500 }
    );
  }
}
