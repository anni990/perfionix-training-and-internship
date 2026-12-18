"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  DeleteStudentModal,
  type DeleteTargetSummary,
} from "@/components/admin/DeleteStudentModal";
import {
  EditStudentModal,
  type EditableStudent,
} from "@/components/admin/EditStudentModal";
import {
  ResumeModal,
  type ResumeStudentSummary,
} from "@/components/admin/ResumeModal";
import {
  ScreenshotModal,
  type PaymentRecordForModal,
} from "@/components/admin/ScreenshotModal";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import {
  formatPaymentChannelLabel,
  formatPaymentStatusLabel,
  isConfirmedPaymentStatus,
  paymentStatusBadgeClass,
} from "@/lib/payment-status";

interface StudentPaymentSummary {
  id: string;
  payment_channel: "MANUAL_QR" | "CASHFREE";
  status: string;
  verification_status?: "PENDING" | "APPROVED" | "REJECTED";
  reconciliation_required?: boolean;
  reconciliation_note?: string | null;
  is_test_payment?: boolean;
  amount: number;
  currency?: string;
  cashfree_order_id?: string | null;
  cashfree_payment_id?: string | null;
  upi_utr?: string | null;
  payment_method?: string | null;
  failure_reason?: string | null;
  screenshot_url: string | null;
  reject_reason: string | null;
  verified_by?: string | null;
  created_at?: string;
  completed_at?: string | null;
  uploaded_at: string;
  verified_at?: string | null;
}

interface StudentRow {
  id: string;
  registration_id: string | null;
  student_name: string;
  college_name: string;
  branch: string;
  academic_year?: string | null;
  internship_course?: string | null;
  mobile: string;
  email: string;
  linkedin_url: string | null;
  github_url: string | null;
  technical_skills: string[];
  resume_url: string | null;
  resume_filename: string | null;
  profile_image_url?: string | null;
  registration_status?: "Pending" | "Confirmed" | "Failed";
  created_at: string;
  payments: StudentPaymentSummary[];
}

export function StudentsTable() {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [colleges, setColleges] = useState<string[]>([]);
  const [branches, setBranches] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [college, setCollege] = useState("");
  const [branch, setBranch] = useState("");
  const [channel, setChannel] = useState("");
  const [status, setStatus] = useState("");
  const [cycleId, setCycleId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedProof, setSelectedProof] = useState<PaymentRecordForModal | null>(null);
  const [selectedResume, setSelectedResume] = useState<ResumeStudentSummary | null>(null);
  const [editingStudent, setEditingStudent] = useState<EditableStudent | null>(null);

  const [actionId, setActionId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PaymentRecordForModal | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTargetSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchStudents = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "15",
      });
      if (search.trim()) qs.set("search", search.trim());
      if (college) qs.set("college", college);
      if (branch) qs.set("branch", branch);
      if (channel) qs.set("channel", channel);
      if (status) qs.set("status", status);
      if (cycleId) qs.set("cycleId", cycleId);

      const res = await fetch(`/api/admin/students?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load students");
      const data = await res.json();
      setStudents(data.students);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      setColleges(data.colleges || []);
      setBranches(data.branches || []);
      if (!silent) {
        setSelectedIds([]);
      }
    } catch {
      if (!silent) {
        setError("Could not load registered students.");
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [page, search, college, branch, channel, status, cycleId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramCycleId = params.get("cycleId")?.trim() || "";
    if (paramCycleId) {
      setCycleId(paramCycleId);
    }
  }, []);

  useEffect(() => {
    void fetchStudents(false);
  }, [fetchStudents]);

  const refreshStudentsSilently = useCallback(
    () => fetchStudents(true),
    [fetchStudents]
  );

  useAutoRefresh(
    refreshStudentsSilently,
    6000,
    !editingStudent && !rejectTarget && !deleteTarget && selectedIds.length === 0 && !actionId
  );

  const hasFilters = Boolean(search || college || branch || channel || status || cycleId);

  const exportUrl = (() => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set("search", search.trim());
    if (college) qs.set("college", college);
    if (branch) qs.set("branch", branch);
    if (channel) qs.set("channel", channel);
    if (status) qs.set("status", status);
    return `/api/admin/students/export?${qs.toString()}`;
  })();

  const toModalPayment = (
    s: StudentRow,
    p: StudentPaymentSummary
  ): PaymentRecordForModal => ({
    ...p,
    student: {
      id: s.id,
      registration_id: s.registration_id,
      student_name: s.student_name,
      email: s.email,
      mobile: s.mobile,
      college_name: s.college_name,
      branch: s.branch,
      registration_status: s.registration_status,
    },
  });

  const handlePaymentAction = async (
    paymentId: string,
    action: "verify" | "reject",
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
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Unable to update payment status.");
      }

      if (selectedProof?.id === paymentId && body.payment) {
        setSelectedProof({
          ...body.payment,
          amount: Number(body.payment.amount),
        });
      }
      setRejectTarget(null);
      setRejectReason("");
      await fetchStudents();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update payment status.");
    } finally {
      setActionId(null);
    }
  };

  const allOnPageSelected =
    students.length > 0 && students.every((s) => selectedIds.includes(s.id));

  const toggleSelectAll = () => {
    if (allOnPageSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(students.map((s) => s.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const promptSingleDelete = (s: StudentRow) => {
    setDeleteIds([s.id]);
    setDeleteTarget({
      count: 1,
      studentName: s.student_name,
      email: s.email,
      mobile: s.mobile,
      college: s.college_name,
    });
  };

  const promptBulkDelete = () => {
    if (selectedIds.length === 0) return;
    setDeleteIds(selectedIds);
    setDeleteTarget({ count: selectedIds.length });
  };

  const handleConfirmDelete = async () => {
    if (deleteIds.length === 0) return;
    setDeleting(true);
    setError(null);
    try {
      if (deleteIds.length === 1) {
        const res = await fetch(`/api/admin/students/${deleteIds[0]}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || "Failed to delete student.");
        }
      } else {
        const res = await fetch("/api/admin/students", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: deleteIds }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || "Failed to delete selected students.");
        }
      }

      if (selectedProof && deleteIds.includes(selectedProof.student.id)) {
        setSelectedProof(null);
      }
      setDeleteIds([]);
      setDeleteTarget(null);
      setSelectedIds([]);
      await fetchStudents();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete student data.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filters & Export */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#0e1118] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search name, PERFIONIX ID, email, mobile, UTR..."
              className="w-full rounded-xl border border-white/10 bg-[#090a0f] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
            />
          </div>

          <select
            value={college}
            onChange={(e) => {
              setPage(1);
              setCollege(e.target.value);
            }}
            className="rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-sm text-white focus:border-amber-300 focus:outline-none"
          >
            <option value="">All Colleges</option>
            {colleges.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={branch}
            onChange={(e) => {
              setPage(1);
              setBranch(e.target.value);
            }}
            className="rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-sm text-white focus:border-amber-300 focus:outline-none"
          >
            <option value="">All Branches</option>
            {branches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            value={channel}
            onChange={(e) => {
              setPage(1);
              setChannel(e.target.value);
            }}
            className="rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-sm text-white focus:border-amber-300 focus:outline-none"
          >
            <option value="">All Payment Methods</option>
            <option value="MANUAL_QR">Manual QR Payments</option>
            <option value="CASHFREE">Cashfree Payments</option>
          </select>

          <select
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
            className="rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-sm text-white focus:border-amber-300 focus:outline-none"
          >
            <option value="">All Payment Statuses</option>
            <option value="PENDING_VERIFICATION">Pending Verification</option>
            <option value="VERIFIED">Verified Payments</option>
            <option value="Success">Cashfree Success</option>
            <option value="REJECTED">Rejected Payments</option>
            <option value="FAILED">Failed Payments</option>
            <option value="Pending">All Pending</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasFilters ? (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setCollege("");
                setBranch("");
                setChannel("");
                setStatus("");
                setCycleId("");
                setPage(1);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.08]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          ) : null}

          <a
            href={exportUrl}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-300"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </a>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-950/25 px-4 py-3">
          <span className="text-sm font-medium text-rose-100">
            {selectedIds.length} student{selectedIds.length > 1 ? "s" : ""} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08]"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={promptBulkDelete}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Unenroll &amp; Delete Selected</span>
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-sm text-rose-200">
          {error}
        </p>
      ) : null}

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0e1118]">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading registered students...</span>
          </div>
        ) : students.length === 0 ? (
          <p className="p-12 text-center text-sm text-slate-400">
            No registered students match the current filters.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1620px] text-left text-sm">
              <thead className="border-b border-white/10 bg-[#090a0f]/70 text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="w-10 px-4 py-3.5">
                    <input
                      type="checkbox"
                      aria-label="Select all students on page"
                      checked={allOnPageSelected}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-white/20 bg-[#090a0f] accent-amber-400"
                    />
                  </th>
                  <th className="px-4 py-3.5">Student Name</th>
                  <th className="px-4 py-3.5">College &amp; Branch</th>
                  <th className="px-4 py-3.5">Contact</th>
                  <th className="px-4 py-3.5">Links &amp; Skills</th>
                  <th className="px-4 py-3.5">Resume</th>
                  <th className="px-4 py-3.5">Payment Method</th>
                  <th className="px-4 py-3.5">Payment Amount</th>
                  <th className="px-4 py-3.5">Transaction ID / UTR</th>
                  <th className="px-4 py-3.5">Payment Status</th>
                  <th className="px-4 py-3.5">Payment Screenshot</th>
                  <th className="px-4 py-3.5">Registered At</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {students.map((s) => {
                  const latestPayment = s.payments[0];
                  const isManual = latestPayment?.payment_channel === "MANUAL_QR";
                  const isVerified =
                    latestPayment?.verification_status === "APPROVED" ||
                    isConfirmedPaymentStatus(latestPayment?.status);
                  const isRejected =
                    latestPayment?.verification_status === "REJECTED" ||
                    latestPayment?.status === "REJECTED" ||
                    latestPayment?.status === "Rejected";
                  const isChecked = selectedIds.includes(s.id);

                  return (
                    <tr
                      key={s.id}
                      className={`transition-colors ${
                        isChecked ? "bg-rose-950/15" : "hover:bg-white/[0.02]"
                      }`}
                    >
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${s.student_name}`}
                          checked={isChecked}
                          onChange={() => toggleSelectOne(s.id)}
                          className="h-4 w-4 rounded border-white/20 bg-[#090a0f] accent-amber-400"
                        />
                      </td>
                      <td className="px-4 py-3.5 font-medium text-white">
                        <div className="flex items-center gap-2.5">
                          {s.profile_image_url ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={s.profile_image_url}
                              alt={s.student_name}
                              className="h-9 w-9 shrink-0 rounded-full border border-white/15 object-cover"
                            />
                          ) : (
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-400/30 bg-amber-400/10 text-xs font-bold text-amber-200">
                              {s.student_name
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((part) => part[0]?.toUpperCase() || "")
                                .join("")}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-medium text-white">
                              {s.student_name}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] font-semibold text-cyan-300">
                              {s.registration_id || "Pending ID"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-300">
                        <p>{s.college_name}</p>
                        <p className="text-xs text-slate-400">
                          {s.branch}
                          {s.academic_year ? ` · ${s.academic_year}` : ""}
                        </p>
                        {s.internship_course ? (
                          <span className="mt-1 inline-block rounded-md border border-amber-300/25 bg-amber-300/10 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                            {s.internship_course}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs text-slate-200">{s.email}</p>
                        <p className="mt-0.5 font-mono text-xs text-slate-400">
                          {s.mobile}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="mb-1.5 flex items-center gap-3 text-xs">
                          {s.linkedin_url ? (
                            <a
                              href={s.linkedin_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                            >
                              <span>LinkedIn</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null}
                          {s.github_url ? (
                            <a
                              href={s.github_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                            >
                              <span>GitHub</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null}
                        </div>
                        <div className="flex max-w-[190px] flex-wrap gap-1">
                          {s.technical_skills.map((skill) => (
                            <span
                              key={skill}
                              className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-slate-200"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {s.resume_url ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedResume({
                                  id: s.id,
                                  student_name: s.student_name,
                                  email: s.email,
                                  mobile: s.mobile,
                                  college_name: s.college_name,
                                  branch: s.branch,
                                  resume_url: s.resume_url!,
                                  resume_filename: s.resume_filename,
                                })
                              }
                              title={s.resume_filename || "View resume"}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-cyan-200 hover:border-cyan-400/50 hover:text-cyan-100"
                            >
                              <FileText className="h-3 w-3" />
                              <span>View</span>
                            </button>
                            <a
                              href={`/api/admin/students/${s.id}/resume?download=1`}
                              title={`Download ${s.resume_filename || "resume"}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[11px] text-amber-200 hover:bg-amber-400/20"
                            >
                              <Download className="h-3 w-3" />
                            </a>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {latestPayment ? (
                          <span
                            className={`inline-block rounded-lg border px-2.5 py-1 text-xs font-medium ${
                              isManual
                                ? "border-cyan-400/30 bg-cyan-400/10 text-cyan-200"
                                : "border-amber-400/30 bg-amber-400/10 text-amber-200"
                            }`}
                          >
                            {formatPaymentChannelLabel(
                              latestPayment.payment_channel
                            )}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-slate-100">
                        {latestPayment ? (
                          <span>
                            ₹{Number(latestPayment.amount).toLocaleString("en-IN")}
                          </span>
                        ) : (
                          <span className="text-xs font-normal text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-300">
                        {latestPayment ? (
                          isManual ? (
                            <span>{latestPayment.upi_utr || "—"}</span>
                          ) : (
                            <div className="space-y-0.5">
                              <p>{latestPayment.cashfree_payment_id || "—"}</p>
                              {latestPayment.cashfree_order_id ? (
                                <p className="text-[10px] text-slate-500">
                                  {latestPayment.cashfree_order_id}
                                </p>
                              ) : null}
                            </div>
                          )
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {latestPayment ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${paymentStatusBadgeClass(
                                  latestPayment.status
                                )}`}
                              >
                                {formatPaymentStatusLabel(latestPayment.status)}
                              </span>
                              {latestPayment.verification_status === "APPROVED" ? (
                                <span className="inline-block rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                  {!isManual &&
                                  latestPayment.verified_by === "Cashfree Auto-Verified"
                                    ? "Approved · Auto"
                                    : "Approved"}
                                </span>
                              ) : null}
                              {latestPayment.reconciliation_required ? (
                                <span className="inline-block rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                                  Reconciliation Needed
                                </span>
                              ) : null}
                              {latestPayment.is_test_payment ? (
                                <span className="inline-block rounded-full border border-cyan-400/35 bg-cyan-400/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-cyan-200">
                                  Test
                                </span>
                              ) : null}
                            </div>
                            {latestPayment.reject_reason ||
                            latestPayment.failure_reason ? (
                              <p className="max-w-[180px] truncate text-[11px] text-rose-300">
                                {latestPayment.reject_reason ||
                                  latestPayment.failure_reason}
                              </p>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">Pending</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {isManual && latestPayment?.screenshot_url ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedProof(toModalPayment(s, latestPayment))
                              }
                              title="View uploaded payment screenshot"
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-amber-300 hover:border-amber-300/50"
                            >
                              <Eye className="h-3 w-3" />
                              <span>View Screenshot</span>
                            </button>
                            <a
                              href={`/api/admin/payments/${latestPayment.id}/screenshot?download=1`}
                              title="Download original screenshot"
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-200 hover:border-cyan-300/50 hover:text-cyan-200"
                            >
                              <Download className="h-3 w-3" />
                            </a>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-400">
                        {new Date(s.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isManual && latestPayment ? (
                            <>
                              <button
                                type="button"
                                disabled={actionId === latestPayment.id || isVerified}
                                onClick={() =>
                                  handlePaymentAction(latestPayment.id, "verify")
                                }
                                title="Verify manual payment"
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-40"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Verify</span>
                              </button>
                              <button
                                type="button"
                                disabled={actionId === latestPayment.id || isRejected}
                                onClick={() => {
                                  setRejectTarget(toModalPayment(s, latestPayment));
                                  setRejectReason(latestPayment.reject_reason || "");
                                }}
                                title="Reject manual payment"
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-400/40 hover:bg-rose-500/30 disabled:opacity-40"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </button>
                            </>
                          ) : null}
                          <button
                            type="button"
                            onClick={() =>
                              setEditingStudent({
                                id: s.id,
                                student_name: s.student_name,
                                college_name: s.college_name,
                                branch: s.branch,
                                academic_year: s.academic_year ?? null,
                                internship_course: s.internship_course ?? null,
                                mobile: s.mobile,
                                email: s.email,
                                linkedin_url: s.linkedin_url,
                                github_url: s.github_url,
                                technical_skills: s.technical_skills,
                              })
                            }
                            title="Edit student details"
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-amber-300/40 hover:text-amber-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => promptSingleDelete(s)}
                            title="Unenroll and permanently delete student"
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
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
          Showing page {page} of {totalPages} ({total} total)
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
        onApprove={(id) => handlePaymentAction(id, "verify")}
        onReject={(p) => {
          setRejectTarget(p);
          setRejectReason(p.reject_reason || "");
        }}
        onDeleteStudent={(p) => {
          setDeleteIds([p.student.id]);
          setDeleteTarget({
            count: 1,
            studentName: p.student.student_name,
            email: p.student.email,
            mobile: p.student.mobile,
            college: p.student.college_name,
          });
        }}
      />

      <ResumeModal
        student={selectedResume}
        onClose={() => setSelectedResume(null)}
      />

      <EditStudentModal
        student={editingStudent}
        onClose={() => setEditingStudent(null)}
        onSaved={fetchStudents}
      />

      <DeleteStudentModal
        target={deleteTarget}
        deleting={deleting}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteIds([]);
        }}
        onConfirm={handleConfirmDelete}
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
              Rejection Reason
            </label>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Blurry screenshot / UTR not visible / payment not received"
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
                onClick={() =>
                  handlePaymentAction(rejectTarget.id, "reject", rejectReason)
                }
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
