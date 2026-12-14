import type { PaymentChannel, PaymentStatus } from "@prisma/client";

export const SUCCESS_PAYMENT_STATUSES: PaymentStatus[] = [
  "Success",
  "SUCCESS",
  "Verified",
  "VERIFIED",
];

export const VERIFIED_PAYMENT_STATUSES: PaymentStatus[] = [
  "Verified",
  "VERIFIED",
];

export const PENDING_VERIFICATION_STATUSES: PaymentStatus[] = [
  "PENDING_VERIFICATION",
];

export const PENDING_GATEWAY_STATUSES: PaymentStatus[] = [
  "Pending",
  "PENDING",
];

export const ALL_PENDING_STATUSES: PaymentStatus[] = [
  "PENDING_VERIFICATION",
  "Pending",
  "PENDING",
];

export const REJECTED_PAYMENT_STATUSES: PaymentStatus[] = [
  "Rejected",
  "REJECTED",
];

export const FAILED_PAYMENT_STATUSES: PaymentStatus[] = [
  "Failed",
  "FAILED",
];

export const ALL_FAILED_OR_REJECTED_STATUSES: PaymentStatus[] = [
  "Failed",
  "FAILED",
  "Rejected",
  "REJECTED",
];

export function isConfirmedPaymentStatus(status?: string | null): boolean {
  return Boolean(
    status && SUCCESS_PAYMENT_STATUSES.includes(status as PaymentStatus)
  );
}

export function isPendingVerificationStatus(status?: string | null): boolean {
  return Boolean(
    status && PENDING_VERIFICATION_STATUSES.includes(status as PaymentStatus)
  );
}

export function isPendingPaymentStatus(status?: string | null): boolean {
  return Boolean(
    status && ALL_PENDING_STATUSES.includes(status as PaymentStatus)
  );
}

export function isFailedOrRejectedStatus(status?: string | null): boolean {
  return Boolean(
    status && ALL_FAILED_OR_REJECTED_STATUSES.includes(status as PaymentStatus)
  );
}

export function formatPaymentStatusLabel(status?: string | null): string {
  switch (status) {
    case "PENDING_VERIFICATION":
      return "Pending Verification";
    case "VERIFIED":
    case "Verified":
      return "Verified";
    case "REJECTED":
    case "Rejected":
      return "Rejected";
    case "SUCCESS":
    case "Success":
      return "Success";
    case "FAILED":
    case "Failed":
      return "Failed";
    case "PENDING":
    case "Pending":
      return "Pending";
    default:
      return status || "Pending";
  }
}

export function paymentStatusBadgeClass(status?: string | null): string {
  if (isConfirmedPaymentStatus(status)) {
    return "border-emerald-400/35 bg-emerald-400/15 text-emerald-300";
  }
  if (isFailedOrRejectedStatus(status)) {
    return "border-rose-400/35 bg-rose-400/15 text-rose-300";
  }
  return "border-amber-400/35 bg-amber-400/15 text-amber-300";
}

export function formatPaymentChannelLabel(
  channel?: PaymentChannel | string | null
): string {
  if (channel === "MANUAL_QR") return "Manual QR";
  return "Cashfree";
}
