"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, ExternalLink, Eye, FileText, Loader2, Pencil, RotateCcw, Search, Trash2 } from "lucide-react";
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

interface StudentRow {
  id: string;
  student_name: string;
  college_name: string;
  branch: string;
  mobile: string;
  email: string;
  linkedin_url: string | null;
  github_url: string | null;
  technical_skills: string[];
  resume_url: string | null;
  resume_filename: string | null;
  created_at: string;
  payments: {
    id: string;
    status: "Pending" | "Success" | "Failed" | "Verified" | "Rejected";
    is_test_payment?: boolean;
    amount: number;
    cashfree_order_id?: string | null;
    cashfree_payment_id?: string | null;
    payment_method?: string | null;
    failure_reason?: string | null;
    screenshot_url: string | null;
    reject_reason: string | null;
    created_at?: string;
    completed_at?: string | null;
    uploaded_at: string;
  }[];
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
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedProof, setSelectedProof] = useState<PaymentRecordForModal | null>(null);
  const [selectedResume, setSelectedResume] = useState<ResumeStudentSummary | null>(null);
  const [editingStudent, setEditingStudent] = useState<EditableStudent | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTargetSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "15",
      });
      if (search.trim()) qs.set("search", search.trim());
      if (college) qs.set("college", college);
      if (branch) qs.set("branch", branch);
      if (status) qs.set("status", status);

      const res = await fetch(`/api/admin/students?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load students");
      const data = await res.json();
      setStudents(data.students);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      setColleges(data.colleges || []);
      setBranches(data.branches || []);
      setSelectedIds([]);
    } catch {
      setError("Could not load registered students.");
    } finally {
      setLoading(false);
    }
  }, [page, search, college, branch, status]);

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  const hasFilters = Boolean(search || college || branch || status);

  const exportUrl = (() => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set("search", search.trim());
    if (college) qs.set("college", college);
    if (branch) qs.set("branch", branch);
    if (status) qs.set("status", status);
    return `/api/admin/students/export?${qs.toString()}`;
  })();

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

  const statusPill = (
    paymentStatus?: "Pending" | "Success" | "Failed" | "Verified" | "Rejected"
  ) => {
    if (paymentStatus === "Success" || paymentStatus === "Verified") {
      return "border-emerald-400/35 bg-emerald-400/15 text-emerald-300";
    }
    if (paymentStatus === "Failed" || paymentStatus === "Rejected") {
      return "border-rose-400/35 bg-rose-400/15 text-rose-300";
    }
    return "border-amber-400/35 bg-amber-400/15 text-amber-300";
  };

  return (
    <div className="space-y-4">
      {/* Filters & Export */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#0e1118] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search name, email, mobile..."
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
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
            className="rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-sm text-white focus:border-amber-300 focus:outline-none"
          >
            <option value="">All Payment Statuses</option>
            <option value="Success">Successful</option>
            <option value="Pending">Pending</option>
            <option value="Failed">Failed</option>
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
                setStatus("");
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

      {/* Bulk Action Bar for Selected Fake Leads / Unenrollments */}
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
            <table className="w-full min-w-[1200px] text-left text-sm">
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
                  <th className="px-4 py-3.5">College</th>
                  <th className="px-4 py-3.5">Branch</th>
                  <th className="px-4 py-3.5">Mobile</th>
                  <th className="px-4 py-3.5">Email</th>
                  <th className="px-4 py-3.5">LinkedIn</th>
                  <th className="px-4 py-3.5">GitHub</th>
                  <th className="px-4 py-3.5">Skills</th>
                  <th className="px-4 py-3.5">Resume</th>
                  <th className="px-4 py-3.5">Payment</th>
                  <th className="px-4 py-3.5">Registered At</th>
                  <th className="px-4 py-3.5 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {students.map((s) => {
                  const latestPayment = s.payments[0];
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
                        {s.student_name}
                      </td>
                      <td className="px-4 py-3.5 text-slate-300">{s.college_name}</td>
                      <td className="px-4 py-3.5 text-slate-300">{s.branch}</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-300">
                        {s.mobile}
                      </td>
                      <td className="px-4 py-3.5 text-slate-300">{s.email}</td>
                      <td className="px-4 py-3.5">
                        {s.linkedin_url ? (
                          <a
                            href={s.linkedin_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                          >
                            <span>Profile</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {s.github_url ? (
                          <a
                            href={s.github_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                          >
                            <span>Repo</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex max-w-[190px] flex-wrap gap-1">
                          {s.technical_skills.map((skill) => (
                            <span
                              key={skill}
                              className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-xs text-slate-200"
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
                              <span>Download</span>
                            </a>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {latestPayment ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusPill(
                                  latestPayment.status
                                )}`}
                              >
                                {latestPayment.status}
                              </span>
                              {latestPayment.is_test_payment ? (
                                <span className="inline-block rounded-full border border-cyan-400/35 bg-cyan-400/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-cyan-200">
                                  Test
                                </span>
                              ) : null}
                              {latestPayment.screenshot_url ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedProof({
                                      id: latestPayment.id,
                                      amount: latestPayment.amount,
                                      screenshot_url: latestPayment.screenshot_url,
                                      status: latestPayment.status,
                                      reject_reason: latestPayment.reject_reason,
                                      uploaded_at: latestPayment.uploaded_at,
                                      student: {
                                        id: s.id,
                                        student_name: s.student_name,
                                        email: s.email,
                                        mobile: s.mobile,
                                        college_name: s.college_name,
                                        branch: s.branch,
                                      },
                                    })
                                  }
                                  title="View linked payment screenshot"
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-200 hover:border-amber-300/40 hover:text-amber-200"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>Proof</span>
                                </button>
                              ) : null}
                            </div>
                            {latestPayment.cashfree_order_id ? (
                              <p className="font-mono text-[10px] text-slate-400">
                                {latestPayment.cashfree_order_id}
                              </p>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">Pending</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-400">
                        {new Date(s.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingStudent({
                                id: s.id,
                                student_name: s.student_name,
                                college_name: s.college_name,
                                branch: s.branch,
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
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => promptSingleDelete(s)}
                            title="Unenroll and permanently delete student"
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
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
    </div>
  );
}
