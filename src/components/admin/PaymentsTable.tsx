"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Eye,
  IndianRupee,
  Loader2,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import {
  DeleteStudentModal,
  type DeleteTargetSummary,
} from "@/components/admin/DeleteStudentModal";
import {
  ScreenshotModal,
  type PaymentRecordForModal,
} from "@/components/admin/ScreenshotModal";

interface StatusCounts {
  all: number;
  Success: number;
  Pending: number;
  Failed: number;
}

interface PaymentSummary {
  totalSuccessfulPayments: number;
  totalCollectedRevenue: number;
  pendingPayments: number;
  failedPayments: number;
}

export function PaymentsTable() {
  const [payments, setPayments] = useState<PaymentRecordForModal[]>([]);
  const [counts, setCounts] = useState<StatusCounts>({
    all: 0,
    Success: 0,
    Pending: 0,
    Failed: 0,
  });
  const [summary, setSummary] = useState<PaymentSummary>({
    totalSuccessfulPayments: 0,
    totalCollectedRevenue: 0,
    pendingPayments: 0,
    failedPayments: 0,
  });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [selectedProof, setSelectedProof] = useState<PaymentRecordForModal | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PaymentRecordForModal | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [deleteStudentId, setDeleteStudentId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTargetSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "15",
      });
      if (statusFilter) qs.set("status", statusFilter);
      if (search.trim()) qs.set("search", search.trim());

      const res = await fetch(`/api/admin/payments?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setPayments(data.payments);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      if (data.counts) setCounts(data.counts);
      if (data.summary) setSummary(data.summary);
    } catch {
      setError("Could not load payment records.");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, search]);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  const handleAction = async (
    paymentId: string,
    action: "approve" | "reject",
    reason?: string
  ) => {
    setActionId(paymentId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/payments/${paymentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reject_reason: reason }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Update failed");
      }
      const { payment } = await res.json();
      const normalized = { ...payment, amount: Number(payment.amount) };
      setPayments((prev) => prev.map((p) => (p.id === normalized.id ? normalized : p)));
      if (selectedProof?.id === normalized.id) {
        setSelectedProof(normalized);
      }
      setRejectTarget(null);
      setRejectReason("");
      fetchPayments();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update payment status.");
    } finally {
      setActionId(null);
    }
  };

  const promptDeleteStudent = (p: PaymentRecordForModal) => {
    setDeleteStudentId(p.student.id);
    setDeleteTarget({
      count: 1,
      studentName: p.student.student_name,
      email: p.student.email,
      mobile: p.student.mobile,
      college: p.student.college_name,
    });
  };

  const handleConfirmDeleteStudent = async () => {
    if (!deleteStudentId) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/students/${deleteStudentId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Unable to delete student record.");
      }
      if (selectedProof?.student.id === deleteStudentId) {
        setSelectedProof(null);
      }
      setDeleteStudentId(null);
      setDeleteTarget(null);
      await fetchPayments();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to delete student record.");
    } finally {
      setDeleting(false);
    }
  };

  const statusBadge = (status: PaymentRecordForModal["status"]) => {
    if (status === "Success" || status === "Verified") {
      return "border-emerald-400/35 bg-emerald-400/15 text-emerald-300";
    }
    if (status === "Failed" || status === "Rejected") {
      return "border-rose-400/35 bg-rose-400/15 text-rose-300";
    }
    return "border-amber-400/35 bg-amber-400/15 text-amber-300";
  };

  const tabs: { value: string; label: string; count: number }[] = [
    { value: "", label: "All", count: counts.all },
    { value: "Success", label: "Successful", count: counts.Success },
    { value: "Pending", label: "Pending", count: counts.Pending },
    { value: "Failed", label: "Failed", count: counts.Failed },
  ];

  return (
    <div className="space-y-4">
      {/* Payment Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Total Collected Revenue</span>
            <IndianRupee className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            ₹{summary.totalCollectedRevenue.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Total Successful Payments</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {summary.totalSuccessfulPayments.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Pending Payments</span>
            <Clock className="h-4 w-4 text-amber-300" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {summary.pendingPayments.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Failed Payments</span>
            <XCircle className="h-4 w-4 text-rose-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {summary.failedPayments.toLocaleString("en-IN")}
          </p>
        </div>
      </div>

      {/* Status Tabs & Search */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#0e1118] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.label}
                type="button"
                onClick={() => {
                  setPage(1);
                  setStatusFilter(tab.value);
                }}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-amber-400 text-slate-950"
                    : "border border-white/10 bg-[#090a0f] text-slate-300 hover:bg-white/[0.06]"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active ? "bg-slate-950/20 text-slate-950" : "bg-white/10 text-slate-300"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search name, email, mobile, order or txn ID..."
            className="w-full rounded-xl border border-white/10 bg-[#090a0f] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
          />
        </div>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-sm text-rose-200">
          {error}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0e1118]">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading payments...</span>
          </div>
        ) : payments.length === 0 ? (
          <p className="p-12 text-center text-sm text-slate-400">
            No payment records found.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="border-b border-white/10 bg-[#090a0f]/70 text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3.5">Student</th>
                  <th className="px-4 py-3.5">Amount</th>
                  <th className="px-4 py-3.5">Order ID</th>
                  <th className="px-4 py-3.5">Transaction ID</th>
                  <th className="px-4 py-3.5">Payment Date</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {payments.map((p) => {
                  const displayDate = p.completed_at || p.created_at || p.uploaded_at;
                  const reasonText = p.failure_reason || p.reject_reason;
                  return (
                    <tr key={p.id} className="transition-colors hover:bg-white/[0.02]">
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-white">{p.student.student_name}</p>
                        <p className="text-xs text-slate-400">{p.student.email}</p>
                        <p className="text-[11px] text-slate-500">
                          {p.student.mobile} · {p.student.college_name} ({p.student.branch})
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-slate-100">
                        <p>₹{Number(p.amount).toLocaleString("en-IN")}</p>
                        <p className="text-[11px] font-normal text-slate-400">
                          {p.currency || "INR"}
                          {p.payment_method ? ` · ${p.payment_method}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-300">
                        {p.cashfree_order_id || "—"}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-300">
                        {p.cashfree_payment_id || "—"}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-400">
                        {new Date(displayDate).toLocaleString()}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadge(
                              p.status
                            )}`}
                          >
                            {p.status}
                          </span>
                          {p.is_test_payment ? (
                            <span className="inline-block rounded-full border border-cyan-400/35 bg-cyan-400/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-200">
                              Test
                            </span>
                          ) : null}
                        </div>
                        {reasonText ? (
                          <p
                            title={reasonText}
                            className="mt-1 max-w-[210px] truncate text-xs text-rose-300"
                          >
                            {reasonText}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {p.screenshot_url ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setSelectedProof(p)}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#090a0f] px-2.5 py-1.5 text-xs font-medium text-amber-300 hover:border-amber-300/50"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>Proof</span>
                              </button>
                              <button
                                type="button"
                                disabled={actionId === p.id || p.status === "Verified"}
                                onClick={() => handleAction(p.id, "approve")}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-40"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={actionId === p.id || p.status === "Rejected"}
                                onClick={() => {
                                  setRejectTarget(p);
                                  setRejectReason(p.reject_reason || "");
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-400/40 hover:bg-rose-500/30 disabled:opacity-40"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </button>
                            </>
                          ) : null}
                          <button
                            type="button"
                            disabled={actionId === p.id}
                            onClick={() => promptDeleteStudent(p)}
                            title="Unenroll and permanently delete student"
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-950/40 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>
          Page {page} of {totalPages} ({total} payments)
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-white/10 bg-[#0e1118] px-3 py-1.5 text-slate-200 disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-lg border border-white/10 bg-[#0e1118] px-3 py-1.5 text-slate-200 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      <ScreenshotModal
        payment={selectedProof}
        onClose={() => setSelectedProof(null)}
        busy={Boolean(selectedProof && actionId === selectedProof.id)}
        onApprove={(id) => handleAction(id, "approve")}
        onReject={(p) => {
          setRejectTarget(p);
          setRejectReason(p.reject_reason || "");
        }}
        onDeleteStudent={promptDeleteStudent}
      />

      <DeleteStudentModal
        target={deleteTarget}
        deleting={deleting}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteStudentId(null);
        }}
        onConfirm={handleConfirmDeleteStudent}
      />

      {rejectTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0e1118] p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Reject Payment</h3>
            <p className="mt-1 text-xs text-slate-400">
              Student: {rejectTarget.student.student_name} ({rejectTarget.student.email})
            </p>
            <label className="mt-4 block text-sm font-medium text-slate-300">
              Reason (optional)
            </label>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Blurry screenshot / UTR not visible"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f] p-3 text-sm text-white placeholder-slate-500 focus:border-rose-400 focus:outline-none"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRejectTarget(null);
                  setRejectReason("");
                }}
                className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionId === rejectTarget.id}
                onClick={() => handleAction(rejectTarget.id, "reject", rejectReason)}
                className="rounded-xl bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
              >
                {actionId === rejectTarget.id ? "Saving..." : "Confirm Reject"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
