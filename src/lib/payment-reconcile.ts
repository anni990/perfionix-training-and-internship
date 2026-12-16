import {
  fetchCashfreeOrder,
  fetchCashfreeOrderPayments,
  formatCashfreePaymentMethod,
  getConfiguredProgramFeeInr,
  type CashfreePaymentItem,
} from "@/lib/cashfree";
import {
  isConfirmedPaymentStatus,
  SUCCESS_PAYMENT_STATUSES,
} from "@/lib/payment-status";
import { prisma } from "@/lib/prisma";
import { reconcileCycleStateTx, runCycleTransaction } from "@/lib/registration-cycles";

export interface ReconcileInput {
  orderId: string;
  paymentStatus: "Success" | "Failed" | "Pending";
  cashfreePaymentId?: string | null;
  paymentAmount?: number | null;
  paymentCurrency?: string | null;
  paymentMethod?: string | null;
  failureReason?: string | null;
  completedAt?: Date | null;
}

export async function reconcileCashfreePaymentInDb(input: ReconcileInput) {
  return runCycleTransaction(async (tx) => {
    const existing = await tx.payment.findUnique({
      where: { cashfree_order_id: input.orderId },
      include: { student: true },
    });

    if (!existing) {
      return { found: false as const };
    }

    const isQualifiedFullPayment =
      !existing.is_test_payment &&
      Number(existing.amount) >= getConfiguredProgramFeeInr();

    // Never allow a later failed/pending event to overwrite an already successful payment
    if (isConfirmedPaymentStatus(existing.status)) {
      if (
        isQualifiedFullPayment &&
        existing.verification_status === "APPROVED" &&
        existing.student.registration_status !== "Confirmed"
      ) {
        const confirmedStudent = await tx.student.update({
          where: { id: existing.student_id },
          data: { registration_status: "Confirmed" },
        });
        return {
          found: true as const,
          alreadyFinalized: true,
          payment: existing,
          student: confirmedStudent,
        };
      }

      return {
        found: true as const,
        alreadyFinalized: true,
        payment: existing,
        student: existing.student,
      };
    }

    if (input.paymentStatus === "Success") {
      const expectedAmount = Number(existing.amount);
      if (
        typeof input.paymentAmount === "number" &&
        Number.isFinite(input.paymentAmount) &&
        Math.abs(expectedAmount - input.paymentAmount) > 0.01
      ) {
        throw new Error(
          `Payment amount mismatch for order ${input.orderId}: expected ${expectedAmount}, got ${input.paymentAmount}.`
        );
      }

      if (
        input.paymentCurrency &&
        input.paymentCurrency.toUpperCase() !== existing.currency.toUpperCase()
      ) {
        throw new Error(
          `Payment currency mismatch for order ${input.orderId}: expected ${existing.currency}, got ${input.paymentCurrency}.`
        );
      }

      const updatedPayment = await tx.payment.update({
        where: { id: existing.id },
        data: {
          status: "Success",
          // Administrative payment approval remains PENDING until explicitly verified by Admin
          verification_status:
            existing.verification_status === "APPROVED" ? "APPROVED" : "PENDING",
          cashfree_payment_id:
            input.cashfreePaymentId || existing.cashfree_payment_id,
          payment_method: input.paymentMethod ?? existing.payment_method,
          failure_reason: null,
          completed_at: input.completedAt ?? new Date(),
        },
      });

      // Seat stays occupied via PENDING verification until admin approves; do NOT auto-confirm enrollment
      const updatedStudent = existing.student.seat_reserved_until
        ? await tx.student.update({
            where: { id: existing.student_id },
            data: {
              seat_reserved_until: null,
            },
          })
        : existing.student;

      if (existing.student.cycle_id) {
        await reconcileCycleStateTx(tx, new Date());
      }

      return {
        found: true as const,
        alreadyFinalized: false,
        payment: updatedPayment,
        student: updatedStudent,
      };
    }

    if (input.paymentStatus === "Failed") {
      const updatedPayment = await tx.payment.update({
        where: { id: existing.id },
        data: {
          status: "Failed",
          cashfree_payment_id:
            input.cashfreePaymentId || existing.cashfree_payment_id,
          payment_method: input.paymentMethod ?? existing.payment_method,
          failure_reason:
            input.failureReason || "Payment could not be completed.",
        },
      });

      const hasOtherSuccess = await tx.payment.findFirst({
        where: {
          student_id: existing.student_id,
          id: { not: existing.id },
          is_test_payment: false,
          status: { in: SUCCESS_PAYMENT_STATUSES },
        },
        select: { id: true },
      });

      let updatedStudent = existing.student;
      if (
        !hasOtherSuccess &&
        existing.student.registration_status !== "Confirmed"
      ) {
        updatedStudent = await tx.student.update({
          where: { id: existing.student_id },
          data: {
            registration_status: "Failed",
            seat_reserved_until: null,
          },
        });
        if (existing.student.cycle_id) {
          await reconcileCycleStateTx(tx, new Date());
        }
      }

      return {
        found: true as const,
        alreadyFinalized: false,
        payment: updatedPayment,
        student: updatedStudent,
      };
    }

    // Pending
    const updatedPayment = await tx.payment.update({
      where: { id: existing.id },
      data: {
        cashfree_payment_id:
          input.cashfreePaymentId || existing.cashfree_payment_id,
        payment_method: input.paymentMethod ?? existing.payment_method,
      },
    });

    return {
      found: true as const,
      alreadyFinalized: false,
      payment: updatedPayment,
      student: existing.student,
    };
  });
}

function pickLatestAttempt(
  attempts: CashfreePaymentItem[]
): CashfreePaymentItem | null {
  if (attempts.length === 0) return null;
  const sorted = [...attempts].sort((a, b) => {
    const ta = a.payment_time ? new Date(a.payment_time).getTime() : 0;
    const tb = b.payment_time ? new Date(b.payment_time).getTime() : 0;
    return tb - ta;
  });
  return sorted[0] ?? null;
}

export async function verifyOrderWithCashfree(orderId: string) {
  const existing = await prisma.payment.findUnique({
    where: { cashfree_order_id: orderId },
    include: { student: true },
  });

  if (!existing) {
    return { found: false as const };
  }

  // If already finalized as Success/Verified, return immediately
  if (isConfirmedPaymentStatus(existing.status)) {
    return reconcileCashfreePaymentInDb({
      orderId,
      paymentStatus: "Success",
      cashfreePaymentId: existing.cashfree_payment_id,
      paymentAmount: Number(existing.amount),
      paymentCurrency: existing.currency,
      paymentMethod: existing.payment_method,
      completedAt: existing.completed_at,
    });
  }

  const [cfOrder, cfPayments] = await Promise.all([
    fetchCashfreeOrder(orderId),
    fetchCashfreeOrderPayments(orderId),
  ]);

  const successAttempt = cfPayments.find(
    (p) => p.payment_status?.toUpperCase() === "SUCCESS"
  );

  if (successAttempt) {
    const completedAt = successAttempt.payment_completion_time
      ? new Date(successAttempt.payment_completion_time)
      : successAttempt.payment_time
        ? new Date(successAttempt.payment_time)
        : new Date();

    return reconcileCashfreePaymentInDb({
      orderId,
      paymentStatus: "Success",
      cashfreePaymentId: String(successAttempt.cf_payment_id),
      paymentAmount: Number(
        successAttempt.payment_amount ?? cfOrder.order_amount
      ),
      paymentCurrency:
        successAttempt.payment_currency ?? cfOrder.order_currency,
      paymentMethod: formatCashfreePaymentMethod(
        successAttempt.payment_group,
        successAttempt.payment_method
      ),
      completedAt,
    });
  }

  // Check if order is PAID on Cashfree even without payment list item
  if (cfOrder.order_status?.toUpperCase() === "PAID") {
    return reconcileCashfreePaymentInDb({
      orderId,
      paymentStatus: "Success",
      paymentAmount: Number(cfOrder.order_amount),
      paymentCurrency: cfOrder.order_currency,
      completedAt: new Date(),
    });
  }

  const latestAttempt = pickLatestAttempt(cfPayments);
  const latestStatus = latestAttempt?.payment_status?.toUpperCase();
  const orderStatus = cfOrder.order_status?.toUpperCase();

  if (
    latestStatus === "FAILED" ||
    latestStatus === "USER_DROPPED" ||
    latestStatus === "CANCELLED" ||
    latestStatus === "VOID" ||
    orderStatus === "EXPIRED" ||
    orderStatus === "TERMINATED"
  ) {
    const reason =
      latestAttempt?.error_details?.error_description ||
      latestAttempt?.payment_message ||
      (latestStatus === "USER_DROPPED" || latestStatus === "CANCELLED"
        ? "Payment was cancelled before completion."
        : orderStatus === "EXPIRED"
          ? "Payment session expired. Please retry your payment."
          : "Payment failed. Please try again.");

    return reconcileCashfreePaymentInDb({
      orderId,
      paymentStatus: "Failed",
      cashfreePaymentId: latestAttempt?.cf_payment_id
        ? String(latestAttempt.cf_payment_id)
        : null,
      paymentMethod: formatCashfreePaymentMethod(
        latestAttempt?.payment_group,
        latestAttempt?.payment_method
      ),
      failureReason: reason,
    });
  }

  return reconcileCashfreePaymentInDb({
    orderId,
    paymentStatus: "Pending",
    cashfreePaymentId: latestAttempt?.cf_payment_id
      ? String(latestAttempt.cf_payment_id)
      : null,
    paymentMethod: formatCashfreePaymentMethod(
      latestAttempt?.payment_group,
      latestAttempt?.payment_method
    ),
  });
}
