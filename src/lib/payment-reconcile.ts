import {
  fetchCashfreeOrder,
  fetchCashfreeOrderPayments,
  formatCashfreePaymentMethod,
  getConfiguredProgramFeeInr,
  type CashfreePaymentItem,
} from "@/lib/cashfree";
import {
  approvePaymentAndAllocateSeatTx,
  CASHFREE_AUTO_VERIFIED_BY,
} from "@/lib/payment-approval";
import {
  isConfirmedPaymentStatus,
  SUCCESS_PAYMENT_STATUSES,
} from "@/lib/payment-status";
import { db } from "@/lib/db";
import {
  reconcileCycleStateTx,
  runCycleTransaction,
} from "@/lib/registration-cycles";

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
    const existing = await tx.payment.findFirst({
      where: { cashfree_order_id: input.orderId },
      include: { student: true },
    });

    if (existing) {
      const expectedPayable = Number(
        existing.discounted_price ?? getConfiguredProgramFeeInr()
      );
      const isQualifiedFullPayment =
        !existing.is_test_payment &&
        Number(existing.amount) >= expectedPayable;

      // Never allow a later failed/pending event to overwrite an already successful payment
      // Auto-approve regardless of later admin gateway toggle changes so in-flight payments never fail to complete
      if (isConfirmedPaymentStatus(existing.status)) {
        if (
          existing.payment_channel === "CASHFREE" &&
          isQualifiedFullPayment &&
          !existing.reconciliation_required &&
          existing.verification_status === "PENDING"
        ) {
          const approval = await approvePaymentAndAllocateSeatTx(tx, {
            paymentId: existing.id,
            studentId: existing.student_id,
            studentName: existing.student.student_name,
            studentEmail: existing.student.email,
            courseName: existing.student.internship_course,
            amount: Number(existing.amount),
            isTestPayment: existing.is_test_payment,
            paymentChannel: existing.payment_channel,
            hasScreenshot: Boolean(existing.screenshot_url),
            existingPaymentStatus: existing.status,
            existingCompletedAt: existing.completed_at,
            previousVerificationStatus: existing.verification_status,
            verifiedBy: CASHFREE_AUTO_VERIFIED_BY,
            approvalReason: "Automatically verified via Cashfree payment confirmation.",
            cycleId: existing.student.cycle_id,
            allowCapacityOverflow: false,
            now: new Date(),
          });

          return {
            found: true as const,
            alreadyFinalized: approval.alreadyApproved,
            materialized: true as const,
            payment: approval.payment,
            student: approval.student,
          };
        }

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
            materialized: true as const,
            payment: existing,
            student: confirmedStudent,
          };
        }

        return {
          found: true as const,
          alreadyFinalized: true,
          materialized: true as const,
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

        const now = new Date();
        const updatedPayment = await tx.payment.update({
          where: { id: existing.id },
          data: {
            status: "Success",
            cashfree_payment_id:
              input.cashfreePaymentId || existing.cashfree_payment_id,
            payment_method: input.paymentMethod ?? existing.payment_method,
            failure_reason: null,
            completed_at: input.completedAt ?? now,
          },
        });

        const expectedPayable = Number(
          updatedPayment.discounted_price ?? getConfiguredProgramFeeInr()
        );
        const isQualifiedAutoApprove =
          existing.payment_channel === "CASHFREE" &&
          !existing.is_test_payment &&
          Number(updatedPayment.amount) >= expectedPayable;

        if (isQualifiedAutoApprove) {
          const approval = await approvePaymentAndAllocateSeatTx(tx, {
            paymentId: updatedPayment.id,
            studentId: existing.student_id,
            studentName: existing.student.student_name,
            studentEmail: existing.student.email,
            courseName: existing.student.internship_course,
            amount: Number(updatedPayment.amount),
            isTestPayment: existing.is_test_payment,
            paymentChannel: existing.payment_channel,
            hasScreenshot: Boolean(existing.screenshot_url),
            existingPaymentStatus: updatedPayment.status,
            existingCompletedAt: updatedPayment.completed_at,
            previousVerificationStatus: existing.verification_status,
            verifiedBy: CASHFREE_AUTO_VERIFIED_BY,
            approvalReason: "Automatically verified via Cashfree payment confirmation.",
            cycleId: existing.student.cycle_id,
            allowCapacityOverflow: false,
            now,
          });

          return {
            found: true as const,
            alreadyFinalized: false,
            materialized: true as const,
            payment: approval.payment,
            student: approval.student,
          };
        }

        const updatedStudent = existing.student.seat_reserved_until
          ? await tx.student.update({
              where: { id: existing.student_id },
              data: { seat_reserved_until: null },
            })
          : existing.student;

        if (existing.student.cycle_id) {
          await reconcileCycleStateTx(tx, now);
        }

        return {
          found: true as const,
          alreadyFinalized: false,
          materialized: true as const,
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
          materialized: true as const,
          payment: updatedPayment,
          student: updatedStudent,
        };
      }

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
        materialized: true as const,
        payment: updatedPayment,
        student: existing.student,
      };
    }

    // -------------------------------------------------------------------------
    // Temporary Checkout Draft Reconciliation & Atomic Materialization
    // -------------------------------------------------------------------------
    const pendingOrder = await tx.pendingCashfreeOrder.findUnique({
      where: { cashfree_order_id: input.orderId },
      select: { id: true, checkout_id: true },
    });

    if (!pendingOrder) {
      return { found: false as const };
    }

    const order = await tx.pendingCashfreeOrder.findUnique({
      where: { id: pendingOrder.id },
      include: { checkout: true },
    });

    if (!order || !order.checkout) {
      return { found: false as const };
    }

    const checkout = order.checkout;
    const now = new Date();

    // If this order was already marked Success and already has a materialized permanent Payment
    if (
      isConfirmedPaymentStatus(order.status) &&
      checkout.materialized_student_id
    ) {
      const existingPermanent = await tx.payment.findFirst({
        where: { cashfree_order_id: order.cashfree_order_id },
        include: { student: true },
      });
      if (existingPermanent) {
        return {
          found: true as const,
          alreadyFinalized: true,
          materialized: true as const,
          checkoutId: checkout.id,
          payment: existingPermanent,
          student: existingPermanent.student,
        };
      }
    }

    if (input.paymentStatus === "Success") {
      const expectedAmount = Number(order.amount);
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
        input.paymentCurrency.toUpperCase() !== order.currency.toUpperCase()
      ) {
        throw new Error(
          `Payment currency mismatch for order ${input.orderId}: expected ${order.currency}, got ${input.paymentCurrency}.`
        );
      }

      const completedAt = input.completedAt ?? now;
      const updatedOrder = await tx.pendingCashfreeOrder.update({
        where: { id: order.id },
        data: {
          status: "Success",
          cashfree_payment_id:
            input.cashfreePaymentId || order.cashfree_payment_id,
          payment_method: input.paymentMethod ?? order.payment_method,
          failure_reason: null,
          completed_at: completedAt,
        },
      });

      const snapshot = await reconcileCycleStateTx(tx, now);
      let student = checkout.materialized_student_id
        ? await tx.student.findUnique({
            where: { id: checkout.materialized_student_id },
          })
        : null;

      if (!student) {
        const existingMatch = await tx.student.findFirst({
          where: {
            OR: [{ email: checkout.email }, { mobile: checkout.mobile }],
          },
        });

        const cycleValid = checkout.cycle_id
          ? await tx.registrationCycle.findUnique({
              where: { id: checkout.cycle_id },
              select: { id: true },
            })
          : null;
        const targetCycleId = cycleValid?.id ?? snapshot.cycle.id;

        if (
          existingMatch &&
          existingMatch.email === checkout.email &&
          existingMatch.mobile === checkout.mobile
        ) {
          student = await tx.student.update({
            where: { id: existingMatch.id },
            data: {
              student_name: checkout.student_name,
              college_name: checkout.college_name,
              branch: checkout.branch,
              internship_course: checkout.internship_course,
              password_hash: existingMatch.password_hash || checkout.password_hash,
              linkedin_url: checkout.linkedin_url,
              github_url: checkout.github_url,
              technical_skills: checkout.technical_skills,
              resume_url: checkout.resume_url,
              resume_filename: checkout.resume_filename,
              cycle_id: existingMatch.cycle_id ?? targetCycleId,
              seat_reserved_until: null,
            },
          });
        } else {
          student = await tx.student.create({
            data: {
              student_name: checkout.student_name,
              college_name: checkout.college_name,
              branch: checkout.branch,
              internship_course: checkout.internship_course,
              password_hash: checkout.password_hash,
              mobile: checkout.mobile,
              email: checkout.email,
              linkedin_url: checkout.linkedin_url,
              github_url: checkout.github_url,
              technical_skills: checkout.technical_skills,
              resume_url: checkout.resume_url,
              resume_filename: checkout.resume_filename,
              registration_status: "Pending",
              cycle_id: targetCycleId,
              seat_reserved_until: null,
            },
          });
        }
      }

      const existingPermanentPayment = await tx.payment.findFirst({
        where: { cashfree_order_id: updatedOrder.cashfree_order_id },
      });

      const permanentPayment = existingPermanentPayment
        ? await tx.payment.update({
            where: { id: existingPermanentPayment.id },
            data: {
              status: "Success",
              cashfree_payment_id:
                updatedOrder.cashfree_payment_id || input.cashfreePaymentId,
              payment_method: updatedOrder.payment_method,
              failure_reason: null,
              completed_at: updatedOrder.completed_at ?? completedAt,
            },
          })
        : await tx.payment.create({
            data: {
              student_id: student.id,
              payment_channel: "CASHFREE",
              cashfree_order_id: updatedOrder.cashfree_order_id,
              cashfree_payment_id: updatedOrder.cashfree_payment_id,
              payment_session_id: updatedOrder.payment_session_id,
              amount: updatedOrder.amount,
              original_price: updatedOrder.original_price,
              discounted_price: updatedOrder.discounted_price,
              discount_percentage: updatedOrder.discount_percentage,
              marketing_label: updatedOrder.marketing_label,
              currency: updatedOrder.currency,
              status: "Success",
              verification_status: "PENDING",
              is_test_payment: updatedOrder.is_test_payment,
              payment_method: updatedOrder.payment_method,
              completed_at: updatedOrder.completed_at ?? completedAt,
              created_at: updatedOrder.created_at,
            },
          });

      await tx.pendingRegistrationCheckout.update({
        where: { id: checkout.id },
        data: {
          status: "COMPLETED",
          materialized_student_id: student.id,
          seat_reserved_until: null,
        },
      });

      // Release any other abandoned draft holds belonging to the same student contact
      await tx.pendingRegistrationCheckout.updateMany({
        where: {
          id: { not: checkout.id },
          materialized_student_id: null,
          OR: [{ email: checkout.email }, { mobile: checkout.mobile }],
        },
        data: {
          status: "EXPIRED",
          seat_reserved_until: null,
        },
      });

      const expectedPayable = Number(
        updatedOrder.discounted_price ?? getConfiguredProgramFeeInr()
      );
      const isQualifiedAutoApprove =
        !updatedOrder.is_test_payment &&
        Number(updatedOrder.amount) >= expectedPayable;

      if (isQualifiedAutoApprove) {
        const approval = await approvePaymentAndAllocateSeatTx(tx, {
          paymentId: permanentPayment.id,
          studentId: student.id,
          studentName: student.student_name,
          studentEmail: student.email,
          courseName: student.internship_course,
          amount: Number(permanentPayment.amount),
          isTestPayment: updatedOrder.is_test_payment,
          paymentChannel: "CASHFREE",
          hasScreenshot: false,
          existingPaymentStatus: permanentPayment.status,
          existingCompletedAt: permanentPayment.completed_at,
          previousVerificationStatus: permanentPayment.verification_status,
          verifiedBy: CASHFREE_AUTO_VERIFIED_BY,
          approvalReason: "Automatically verified via Cashfree payment confirmation.",
          cycleId: student.cycle_id,
          allowCapacityOverflow: false,
          now,
        });

        return {
          found: true as const,
          alreadyFinalized: false,
          materialized: true as const,
          checkoutId: checkout.id,
          payment: approval.payment,
          student: approval.student,
        };
      }

      await reconcileCycleStateTx(tx, now);

      return {
        found: true as const,
        alreadyFinalized: false,
        materialized: true as const,
        checkoutId: checkout.id,
        payment: permanentPayment,
        student,
      };
    }

    if (input.paymentStatus === "Failed") {
      // Never overwrite an already successful order or completed checkout
      if (
        isConfirmedPaymentStatus(order.status) ||
        checkout.materialized_student_id
      ) {
        const permanent = await tx.payment.findFirst({
          where: { cashfree_order_id: order.cashfree_order_id },
          include: { student: true },
        });
        if (permanent) {
          return {
            found: true as const,
            alreadyFinalized: true,
            materialized: true as const,
            checkoutId: checkout.id,
            payment: permanent,
            student: permanent.student,
          };
        }
      }

      const updatedOrder = await tx.pendingCashfreeOrder.update({
        where: { id: order.id },
        data: {
          status: "Failed",
          cashfree_payment_id:
            input.cashfreePaymentId || order.cashfree_payment_id,
          payment_method: input.paymentMethod ?? order.payment_method,
          failure_reason:
            input.failureReason ||
            "Your payment was not completed. Your registration has not been submitted.",
        },
      });

      await tx.pendingRegistrationCheckout.update({
        where: { id: checkout.id },
        data: {
          status: "FAILED",
          seat_reserved_until: null,
        },
      });

      if (checkout.cycle_id) {
        await reconcileCycleStateTx(tx, now);
      }

      return {
        found: true as const,
        alreadyFinalized: false,
        materialized: false as const,
        checkoutId: checkout.id,
        payment: updatedOrder,
        student: {
          id: checkout.id,
          student_name: checkout.student_name,
          registration_status: "Failed" as const,
        },
      };
    }

    const updatedPendingOrder = await tx.pendingCashfreeOrder.update({
      where: { id: order.id },
      data: {
        cashfree_payment_id:
          input.cashfreePaymentId || order.cashfree_payment_id,
        payment_method: input.paymentMethod ?? order.payment_method,
      },
    });

    return {
      found: true as const,
      alreadyFinalized: false,
      materialized: false as const,
      checkoutId: checkout.id,
      payment: updatedPendingOrder,
      student: {
        id: checkout.id,
        student_name: checkout.student_name,
        registration_status: "Pending" as const,
      },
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
  const existingPermanent = await db.payment.findFirst({
    where: { cashfree_order_id: orderId },
    include: { student: true },
  });

  if (existingPermanent && isConfirmedPaymentStatus(existingPermanent.status)) {
    return reconcileCashfreePaymentInDb({
      orderId,
      paymentStatus: "Success",
      cashfreePaymentId: existingPermanent.cashfree_payment_id,
      paymentAmount: Number(existingPermanent.amount),
      paymentCurrency: existingPermanent.currency,
      paymentMethod: existingPermanent.payment_method,
      completedAt: existingPermanent.completed_at,
    });
  }

  if (!existingPermanent) {
    const pendingOrder = await db.pendingCashfreeOrder.findUnique({
      where: { cashfree_order_id: orderId },
      include: { checkout: true },
    });

    if (!pendingOrder) {
      return { found: false as const };
    }

    if (isConfirmedPaymentStatus(pendingOrder.status)) {
      return reconcileCashfreePaymentInDb({
        orderId,
        paymentStatus: "Success",
        cashfreePaymentId: pendingOrder.cashfree_payment_id,
        paymentAmount: Number(pendingOrder.amount),
        paymentCurrency: pendingOrder.currency,
        paymentMethod: pendingOrder.payment_method,
        completedAt: pendingOrder.completed_at,
      });
    }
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
