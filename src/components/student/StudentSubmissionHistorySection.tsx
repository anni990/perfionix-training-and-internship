"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ClipboardList,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  formatFileSize,
  type PreviewableDocument,
} from "@/components/admin/DocumentPreviewModal";
import type { StudentSubmissionRecord } from "@/components/student/SubmissionDetailsModal";
import { CompactPaginationBar } from "@/components/training/CompactPaginationBar";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import {
  formatIsoToIst12HourTime,
  formatIsoToIstDdMmYyyy,
} from "@/lib/ist-time";
import { TRAINING_BROADCAST_CHANNEL } from "@/lib/student-portal";
import {
  getSubmissionStatusLabel,
  type PaginationMeta,
} from "@/lib/submission-helpers";

interface SubmissionHistoryApiResponse {
  stats: {
    totalSubmissions: number;
    underReview: number;
    evaluated: number;
    lateSubmissions: number;
  };
  items: StudentSubmissionRecord[];
  pagination: PaginationMeta;
  filterOptions: {
    modules: string[];
    assignments: Array<{
      id: string;
      title: string;
      module_name: string;
    }>;
  };
}

interface StudentSubmissionHistorySectionProps {
  onViewDetails: (sub: StudentSubmissionRecord) => void;
  onPreviewDocument?: (doc: PreviewableDocument) => void;
  onSessionRevoked: () => void;
}

export function StudentSubmissionHistorySection({
  onViewDetails,
  onPreviewDocument,
  onSessionRevoked,
}: StudentSubmissionHistorySectionProps) {
  const [moduleFilter, setModuleFilter] = useState("ALL");
  const [assignmentFilter, setAssignmentFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<SubmissionHistoryApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reqSeqRef = useRef(0);

  const fetchHistory = useCallback(
    async (silent = false) => {
      const seq = ++reqSeqRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const qs = new URLSearchParams({
          page: String(page),
          pageSize: "5",
          module: moduleFilter,
          assignmentId: assignmentFilter,
          status: statusFilter,
          search: searchQuery.trim(),
        });
        const res = await fetch(`/api/student/submissions?${qs.toString()}`, {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        });
        if (res.status === 401) {
          onSessionRevoked();
          return;
        }
        if (!res.ok) {
          throw new Error("Unable to load submission history.");
        }
        const json = (await res.json()) as SubmissionHistoryApiResponse;
        if (seq !== reqSeqRef.current) return;
        setData(json);
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load submission history."
          );
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [
      page,
      moduleFilter,
      assignmentFilter,
      statusFilter,
      searchQuery,
      onSessionRevoked,
    ]
  );

  useEffect(() => {
    void fetchHistory(false);
  }, [fetchHistory]);

  const refreshSilently = useCallback(() => fetchHistory(true), [fetchHistory]);

  useAutoRefresh(refreshSilently, 5000, true);

  useEffect(() => {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
      return;
    }
    const ch = new BroadcastChannel(TRAINING_BROADCAST_CHANNEL);
    ch.onmessage = (evt) => {
      if (evt.data?.type === "TRAINING_UPDATED") {
        void fetchHistory(true);
      }
    };
    return () => ch.close();
  }, [fetchHistory]);

  const stats = data?.stats ?? {
    totalSubmissions: 0,
    underReview: 0,
    evaluated: 0,
    lateSubmissions: 0,
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#11131a]/90 p-5 backdrop-blur-xl">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/10 text-amber-300">
            <ClipboardList className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              Submission History
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Complete record of your submitted assignments, scores, mentor
              feedback, and evaluation statuses.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchHistory(false)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Overview Stats Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Total Submissions
          </p>
          <p className="mt-1.5 text-2xl font-bold text-white">
            {stats.totalSubmissions}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-400/25 bg-[#11131a]/90 p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-amber-300">
            Under Review
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-300">
            {stats.underReview}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-400/25 bg-[#11131a]/90 p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-300">
            Evaluated
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-300">
            {stats.evaluated}
          </p>
        </div>
        <div className="rounded-2xl border border-orange-400/25 bg-[#11131a]/90 p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-orange-300">
            Late Submissions
          </p>
          <p className="mt-1.5 text-2xl font-bold text-orange-300">
            {stats.lateSubmissions}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 p-4 space-y-3">
        <div className="grid gap-3 md:grid-cols-4">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              Search History
            </label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Assignment, repo, feedback..."
                className="w-full rounded-xl border border-white/10 bg-[#090a0f] py-2 pl-8 pr-7 text-xs text-white placeholder-slate-500 focus:border-amber-400/60 focus:outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              Module
            </label>
            <select
              value={moduleFilter}
              onChange={(e) => {
                setModuleFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400/60 focus:outline-none"
            >
              <option value="ALL">All Modules</option>
              {(data?.filterOptions.modules ?? []).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              Assignment
            </label>
            <select
              value={assignmentFilter}
              onChange={(e) => {
                setAssignmentFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400/60 focus:outline-none"
            >
              <option value="ALL">All Assignments</option>
              {(data?.filterOptions.assignments ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title} ({a.module_name})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              Submission Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400/60 focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="EVALUATED">Evaluated</option>
              <option value="NEEDS_REVISION">Needs Revision</option>
              <option value="LATE_SUBMISSION">Late Submissions</option>
            </select>
          </div>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      ) : null}

      {/* Submission Cards (Fixed height internal scroll, 5 per page) */}
      {loading && !data ? (
        <div className="flex items-center justify-center rounded-2xl border border-white/10 bg-[#11131a]/90 py-14 text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-300" />
          <span className="text-sm">Loading your submission history...</span>
        </div>
      ) : (data?.items.length ?? 0) === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 p-10 text-center text-sm text-slate-400">
          No assignment submissions found for the selected filters.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 p-3 backdrop-blur-xl sm:p-4">
            <div className="perfionix-scrollbar h-[460px] space-y-3 overflow-y-auto overflow-x-hidden pr-1 sm:h-[520px]">
              {data!.items.map((sub) => {
            const statusClass =
              sub.status === "GRADED"
                ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
                : sub.status === "NEEDS_REVISION"
                  ? "border-orange-400/35 bg-orange-400/15 text-orange-300"
                  : "border-amber-400/35 bg-amber-400/15 text-amber-300";

            return (
              <div
                key={sub.id}
                className="flex flex-col rounded-2xl border border-white/10 bg-[#11131a]/90 p-5"
              >
                {/* Fixed Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-bold text-white">
                        {sub.assignment_title}
                      </h3>
                      <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                        {sub.module_name}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Submitted:{" "}
                      {formatIsoToIstDdMmYyyy(sub.submitted_at)},{" "}
                      {formatIsoToIst12HourTime(sub.submitted_at)} IST
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {sub.is_late ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/35 bg-orange-400/15 px-2.5 py-0.5 text-[10px] font-semibold text-orange-300">
                        <AlertTriangle className="h-3 w-3" />
                        <span>Late</span>
                      </span>
                    ) : null}
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusClass}`}
                    >
                      {getSubmissionStatusLabel(sub.status, sub.is_late)}
                    </span>
                    <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                      {sub.marks !== null
                        ? `${sub.marks} / ${sub.max_marks}`
                        : `Max ${sub.max_marks}`}
                    </span>
                  </div>
                </div>

                {/* Fixed-Height Internal Scrollable Content */}
                <div className="perfionix-scrollbar my-3 h-32 overflow-y-auto overflow-x-hidden rounded-xl border border-white/10 bg-[#090a0f]/90 p-3.5 space-y-2 text-xs">
                  <div className="space-y-1">
                    <a
                      href={sub.github_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1.5 break-all font-mono text-cyan-300 hover:underline"
                    >
                      <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{sub.github_url}</span>
                    </a>
                    <p className="text-[11px] text-slate-400">
                      Branch: <span className="text-slate-200">{sub.branch_name}</span>
                    </p>
                  </div>

                  {sub.note ? (
                    <p className="whitespace-pre-wrap break-words text-slate-300">
                      <span className="font-semibold text-slate-400">Notes:</span>{" "}
                      {sub.note}
                    </p>
                  ) : null}

                  {sub.attachments.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] font-semibold text-slate-400">
                        Attachments:
                      </span>
                      {sub.attachments.map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() =>
                            onPreviewDocument?.({
                              id: att.id,
                              display_name: att.display_name,
                              original_filename: att.original_filename,
                              file_extension: att.file_extension,
                              preview_url: att.preview_url || att.download_url,
                              download_url: att.download_url,
                              file_size_bytes: att.file_size_bytes,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-amber-200 hover:border-amber-400/40"
                        >
                          <FileText className="h-3 w-3" />
                          <span className="max-w-[150px] truncate">
                            {att.display_name}
                          </span>
                          <span className="text-slate-500">
                            ({formatFileSize(att.file_size_bytes)})
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {sub.feedback ? (
                    <p className="whitespace-pre-wrap break-words rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2 text-emerald-200">
                      <span className="font-semibold">Mentor Feedback:</span>{" "}
                      {sub.feedback}
                    </p>
                  ) : (
                    <p className="text-slate-500">
                      Awaiting mentor evaluation feedback.
                    </p>
                  )}
                </div>

                {/* Fixed Footer Action */}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => onViewDetails(sub)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-400 hover:text-slate-950"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>View Submission Details</span>
                  </button>
                </div>
              </div>
            );
          })}
            </div>
          </div>

          {data ? (
            <CompactPaginationBar
              page={data.pagination.page}
              totalPages={data.pagination.totalPages}
              totalItems={data.pagination.totalItems}
              rangeStart={data.pagination.rangeStart}
              rangeEnd={data.pagination.rangeEnd}
              nounPlural="submissions"
              onPageChange={(nextPage) => setPage(nextPage)}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
