import type {
  PaymentChannel,
  PaymentStatus,
  PaymentVerificationStatus,
  Prisma,
} from "@prisma/client";
import { buildPaymentVerificationNotificationEvent } from "@/lib/notification-templates";
import { assignSequentialRegistrationIdTx } from "@/lib/registration-id";
import {
  countOccupiedSeatsInCycle,
  reconcileCycleStateTx,
} from "@/lib/registration-cycles";

export const CASHFREE_AUTO_VERIFIED_BY = "Cashfree Auto-Verified";

export interface ApprovePaymentSeatInput {
  paymentId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  courseName?: string | null;
  amount: number;
  isTestPayment: boolean;
  paymentChannel: PaymentChannel;
  hasScreenshot: boolean;
  existingPaymentStatus: PaymentStatus;
  existingCompletedAt?: Date | null;
  previousVerificationStatus: PaymentVerificationStatus;
  verifiedBy: string;
  approvalReason: string;
  loginUrl?: string;
  cycleId?: string | null;
  allowCapacityOverflow?: boolean;
  now?: Date;
}

/**
 * Shared atomic payment-approval and seat-allocation transaction helper.
 * Used identically by Manual QR admin approvals and Cashfree automatic verification
 * so seat counting, status promotion, audit logs, and cycle limits stay consistent.
 */
export async function approvePaymentAndAllocateSeatTx(
  tx: Prisma.TransactionClient,
  input: ApprovePaymentSeatInput
) {
  const now = input.now ?? new Date();

  const existingStudent = await tx.student.findUnique({
    where: { id: input.studentId },
    select: {
      id: true,
      registration_status: true,
      cycle_id: true,
    },
  });

  if (!existingStudent) {
    throw new Error(`Student ${input.studentId} not found during payment approval.`);
  }

  const targetCycleId = input.cycleId ?? existingStudent.cycle_id;

  // Idempotent guard: never log or allocate twice if already approved & confirmed
  if (
    input.previousVerificationStatus === "APPROVED" &&
    (input.isTestPayment || existingStudent.registration_status === "Confirmed")
  ) {
    const [payment, student] = await Promise.all([
      tx.payment.findUniqueOrThrow({ where: { id: input.paymentId } }),
      tx.student.findUniqueOrThrow({ where: { id: input.studentId } }),
    ]);
    return {
      approved: true as const,
      reconciliationRequired: false as const,
      alreadyApproved: true as const,
      payment,
      student,
      notificationEvent: null,
    };
  }

  // Enforce strict capacity on automatic approval when a seat reservation expired and batch filled
  if (
    !input.isTestPayment &&
    !input.allowCapacityOverflow &&
    targetCycleId &&
    existingStudent.registration_status !== "Confirmed"
  ) {
    const cycle = await tx.registrationCycle.findUnique({
      where: { id: targetCycleId },
      select: { id: true, max_limit: true },
    });

    if (cycle) {
      const counts = await countOccupiedSeatsInCycle(tx, cycle.id, now);
      if (counts.confirmedCount >= cycle.max_limit) {
        const note =
          "Payment succeeded after temporary seat reservation expired and all batch seats were already filled. Flagged for admin reconciliation or refund.";
        const flaggedPayment = await tx.payment.update({
          where: { id: input.paymentId },
          data: {
            reconciliation_required: true,
            reconciliation_note: note,
            verification_status: "PENDING",
          },
        });
        const pendingStudent = await tx.student.update({
          where: { id: input.studentId },
          data: { seat_reserved_until: null },
        });
        await reconcileCycleStateTx(tx, now);
        return {
          approved: false as const,
          reconciliationRequired: true as const,
          alreadyApproved: false as const,
          payment: flaggedPayment,
          student: pendingStudent,
          notificationEvent: null,
        };
      }
    }
  }

  let student = await tx.student.update({
    where: { id: input.studentId },
    data: {
      registration_status: input.isTestPayment
        ? existingStudent.registration_status
        : "Confirmed",
      seat_reserved_until: null,
    },
  });

  if (!input.isTestPayment && !student.registration_id) {
    const assignedRegId = await assignSequentialRegistrationIdTx(tx, student.id);
    student = { ...student, registration_id: assignedRegId };
  }

  const payment = await tx.payment.update({
    where: { id: input.paymentId },
    data: {
      status:
        input.paymentChannel === "CASHFREE" && !input.hasScreenshot
          ? input.existingPaymentStatus
          : "VERIFIED",
      verification_status: "APPROVED",
      reconciliation_required: false,
      reconciliation_note: null,
      approved_at: now,
      rejected_at: null,
      verified_at: now,
      completed_at: input.existingCompletedAt ?? now,
      verified_by: input.verifiedBy,
      reject_reason: null,
      failure_reason: null,
    },
  });

  await tx.paymentVerificationLog.create({
    data: {
      payment_id: input.paymentId,
      student_id: input.studentId,
      action: "APPROVED",
      previous_status: input.previousVerificationStatus,
      new_status: "APPROVED",
      admin_email: input.verifiedBy,
      reason: input.approvalReason,
    },
  });

  let notificationEvent: {
    id: string;
    event_type: string;
    status: string;
    created_at: Date;
  } | null = null;

  if (input.loginUrl) {
    const notificationData = buildPaymentVerificationNotificationEvent({
      studentId: input.studentId,
      registrationId: student.registration_id ?? input.studentId,
      paymentId: input.paymentId,
      studentName: input.studentName,
      studentEmail: input.studentEmail,
      courseName: input.courseName || "AI/ML",
      amount: input.amount,
      verificationStatus: "APPROVED",
      loginUrl: input.loginUrl,
    });

    notificationEvent = await tx.notificationEvent.create({
      data: notificationData,
      select: {
        id: true,
        event_type: true,
        status: true,
        created_at: true,
      },
    });
  }

  if (targetCycleId) {
    await reconcileCycleStateTx(tx, now);
  }

  return {
    approved: true as const,
    reconciliationRequired: false as const,
    alreadyApproved: false as const,
    payment,
    student,
    notificationEvent,
  };
}
