"use client";

import { useEffect, useState } from "react";
import { Check, Download, RotateCcw, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  formatPaymentChannelLabel,
  formatPaymentStatusLabel,
  isConfirmedPaymentStatus,
} from "@/lib/payment-status";

export interface PaymentRecordForModal {
  id: string;
  payment_channel?: "MANUAL_QR" | "CASHFREE";
  amount: number;
  currency?: string;
  cashfree_order_id?: string | null;
  cashfree_payment_id?: string | null;
  upi_utr?: string | null;
  payment_method?: string | null;
  failure_reason?: string | null;
  screenshot_url: string | null;
  status: string;
  verification_status?: "PENDING" | "APPROVED" | "REJECTED";
  is_test_payment?: boolean;
  reject_reason: string | null;
  verified_by?: string | null;
  reconciliation_required?: boolean;
  reconciliation_note?: string | null;
  created_at?: string;
  completed_at?: string | null;
  uploaded_at: string;
  verified_at?: string | null;
  approved_at?: string | null;
  rejected_at?: string | null;
  notifications?: Array<{
    id: string;
    event_type: string;
    status: string;
    created_at: string;
  }>;
  student: {
    id: string;
    registration_id?: string | null;
    student_name: string;
    email: string;
    mobile: string;
    college_name: string;
    branch: string;
    internship_course?: string | null;
    registration_status?: "Pending" | "Confirmed" | "Failed";
    created_at?: string;
  };
}

export function ScreenshotModal({
  payment,
  onClose,
  onApprove,
  onReject,
  onDeleteStudent,
  busy = false,
}: {
  payment: PaymentRecordForModal | null;
  onClose: () => void;
  onApprove?: (paymentId: string) => void;
  onReject?: (payment: PaymentRecordForModal) => void;
  onDeleteStudent?: (payment: PaymentRecordForModal) => void;
  busy?: boolean;
}) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setZoom(1);
  }, [payment?.id]);

  if (!payment) return null;

  const viewSrc = `/api/admin/payments/${payment.id}/screenshot`;
  const downloadHref = `/api/admin/payments/${payment.id}/screenshot?download=1`;
  const isManual =
    payment.payment_channel === "MANUAL_QR" || Boolean(payment.screenshot_url);
  const canApproveGateway =
    !isManual && isConfirmedPaymentStatus(payment.status);
  const isApproved = payment.verification_status === "APPROVED";
  const isRejected = payment.verification_status === "REJECTED";
  const isVerifiedCashfree = !isManual && canApproveGateway && isApproved;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Payment Screenshot Preview"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] shadow-2xl">
        {/* Header with Linked Student Details & Zoom/Download Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-white">
              Payment Proof — {payment.student.student_name}
            </h2>
            <p className="text-xs text-slate-400">
              {payment.student.email} · {payment.student.mobile} ·{" "}
              {payment.student.college_name} ({payment.student.branch})
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
              title="Zoom out"
              className="rounded-lg border border-white/15 bg-white/[0.04] p-2 text-slate-200 hover:bg-white/[0.08]"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="min-w-12 text-center text-xs font-medium text-slate-300">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              title="Zoom in"
              className="rounded-lg border border-white/15 bg-white/[0.04] p-2 text-slate-200 hover:bg-white/[0.08]"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="Reset zoom"
              className="rounded-lg border border-white/15 bg-white/[0.04] p-2 text-slate-200 hover:bg-white/[0.08]"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            {payment.screenshot_url ? (
              <a
                href={downloadHref}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </a>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg border border-white/15 bg-white/[0.04] p-2 text-slate-300 hover:bg-white/[0.08]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Image Viewport / Cashfree Proof Summary */}
        <div className="flex-1 overflow-auto bg-[#07080d] p-6">
          <div className="flex min-h-[280px] items-center justify-center">
            {payment.screenshot_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={viewSrc}
                alt={`Payment screenshot for ${payment.student.student_name}`}
                style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
                className="max-h-[65vh] w-auto rounded-lg object-contain transition-transform duration-150"
              />
            ) : (
              <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0e1118] p-6 text-sm text-slate-300 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Cashfree Gateway Payment Proof
                </p>
                <div className="flex justify-between gap-3 border-b border-white/10 pb-2">
                  <span className="text-slate-400">Registration ID</span>
                  <span className="font-mono text-xs text-white">
                    {payment.student.registration_id || "Pending Approval"}
                  </span>
                </div>
                <div className="flex justify-between gap-3 border-b border-white/10 pb-2">
                  <span className="text-slate-400">Cashfree Order ID</span>
                  <span className="font-mono text-xs text-white">{payment.cashfree_order_id || "—"}</span>
                </div>
                <div className="flex justify-between gap-3 border-b border-white/10 pb-2">
                  <span className="text-slate-400">Transaction ID</span>
                  <span className="font-mono text-xs text-white">{payment.cashfree_payment_id || "—"}</span>
                </div>
                <div className="flex justify-between gap-3 border-b border-white/10 pb-2">
                  <span className="text-slate-400">Gateway Status</span>
                  <span className="font-semibold text-white">{formatPaymentStatusLabel(payment.status)}</span>
                </div>
                <div className="flex justify-between gap-3 border-b border-white/10 pb-2">
                  <span className="text-slate-400">Verification Status</span>
                  <span className="font-semibold text-amber-300">
                    {payment.verification_status === "APPROVED"
                      ? "Approved"
                      : payment.verification_status === "REJECTED"
                        ? "Rejected"
                        : "Pending Verification"}
                  </span>
                </div>
                <div className="flex justify-between gap-3 border-b border-white/10 pb-2">
                  <span className="text-slate-400">Verification Type</span>
                  <span className="font-semibold text-cyan-200">
                    {isApproved
                      ? payment.verified_by === "Cashfree Auto-Verified"
                        ? "Automatically Verified"
                        : "Manually Verified"
                      : "Awaiting Verification"}
                  </span>
                </div>
                <div className="flex justify-between gap-3 border-b border-white/10 pb-2">
                  <span className="text-slate-400">Seat Allocation</span>
                  <span className="font-semibold text-emerald-300">
                    {payment.student.registration_status === "Confirmed"
                      ? "Confirmed"
                      : payment.reconciliation_required
                        ? "Reconciliation Required"
                        : "Pending"}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Student Dashboard Access</span>
                  <span className="font-semibold text-emerald-300">
                    {!payment.is_test_payment &&
                    isApproved &&
                    payment.student.registration_status === "Confirmed"
                      ? "Granted"
                      : "Restricted"}
                  </span>
                </div>
                {payment.reconciliation_required && payment.reconciliation_note ? (
                  <p className="rounded-lg border border-amber-400/35 bg-amber-950/35 p-2.5 text-xs text-amber-200">
                    {payment.reconciliation_note}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* Footer metadata & Manual Verification Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3 text-xs text-slate-400">
          <div className="space-y-0.5">
            <p>
              Method:{" "}
              <strong className="text-slate-200">
                {formatPaymentChannelLabel(payment.payment_channel)}
              </strong>{" "}
              · Amount:{" "}
              <strong className="text-slate-200">
                ₹{Number(payment.amount).toLocaleString("en-IN")}
              </strong>{" "}
              · Status:{" "}
              <strong className="text-slate-200">
                {formatPaymentStatusLabel(payment.status)}
              </strong>
            </p>
            <p>
              Submitted:{" "}
              {new Date(
                payment.created_at || payment.uploaded_at
              ).toLocaleString()}
              {payment.upi_utr ? ` · UTR: ${payment.upi_utr}` : ""}
              {payment.verified_by ? ` · Checked by: ${payment.verified_by}` : ""}
            </p>
            {payment.reject_reason ? (
              <p className="text-rose-300">Reject reason: {payment.reject_reason}</p>
            ) : null}
          </div>

          {onApprove || onReject || onDeleteStudent ? (
            <div className="flex flex-wrap items-center gap-2">
              {(isManual || (canApproveGateway && !isApproved)) && onApprove ? (
                <button
                  type="button"
                  disabled={busy || isApproved}
                  onClick={() => onApprove(payment.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Approve Payment</span>
                </button>
              ) : null}
              {(isManual || canApproveGateway) && onReject ? (
                <button
                  type="button"
                  disabled={busy || isRejected || isVerifiedCashfree}
                  title={
                    isVerifiedCashfree
                      ? "Verified Cashfree payments cannot be rejected"
                      : undefined
                  }
                  onClick={() => {
                    if (isVerifiedCashfree) return;
                    onReject(payment);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-400/40 hover:bg-rose-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Reject Payment</span>
                </button>
              ) : null}
              {onDeleteStudent ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDeleteStudent(payment)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Student</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
