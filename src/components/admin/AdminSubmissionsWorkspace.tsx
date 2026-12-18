"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderGit2,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";
import { CompactPaginationBar } from "@/components/training/CompactPaginationBar";
import {
  SearchableFilterDropdown,
  type SearchableFilterOption,
} from "@/components/training/SearchableFilterDropdown";
import { formatFileSize, type PreviewableDocument } from "@/components/admin/DocumentPreviewModal";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import {
  formatIsoToIst12HourTime,
  formatIsoToIstDdMmYyyy,
} from "@/lib/ist-time";
import { TRAINING_BROADCAST_CHANNEL } from "@/lib/student-portal";
import {
  getSubmissionStatusLabel,
  paginateList,
  type PaginationMeta,
  type SubmissionCategoryMode,
  type SubmissionFilterStatus,
} from "@/lib/submission-helpers";

export interface AdminCategorizedSubmissionItem {
  id: string;
  is_missing: boolean;
  assignment_id: string;
  assignment_title: string;
  assignment_description: string;
  module_name: string;
  max_marks: number;
  deadline: string | null;
  attachments: Array<{
    id: string;
    display_name: string;
    original_filename: string;
    file_extension: string;
    mime_type: string;
    file_size_bytes: number;
    preview_url: string;
    download_url: string;
  }>;
  cycle_id: string | null;
  cycle_name: string;
  student_id: string;
  student_registration_id: string | null;
  student_name: string;
  student_email: string;
  student_profile_image_url?: string | null;
  github_url: string | null;
  branch_name: string | null;
  note: string | null;
  status: "PENDING_REVIEW" | "GRADED" | "NEEDS_REVISION" | "NOT_SUBMITTED";
  marks: number | null;
  feedback: string | null;
  graded_by: string | null;
  is_late: boolean;
  submitted_at: string | null;
  updated_at: string | null;
  graded_at: string | null;
}

interface AdminSubmissionsResponse {
  stats: {
    totalSubmissions: number;
    underReview: number;
    evaluated: number;
    lateSubmissions: number;
    notSubmitted: number;
  };
  items: AdminCategorizedSubmissionItem[];
  pagination: PaginationMeta;
  moduleSummaries: Array<{
    moduleName: string;
    assignmentsCount: number;
    totalSubmissions: number;
    underReview: number;
    evaluated: number;
    lateSubmissions: number;
    notSubmitted: number;
  }>;
  dropdownOptions: {
    students: Array<{
      id: string;
      registrationId: string;
      name: string;
      email: string;
      cycleId: string | null;
      cycleName: string;
      totalSubmissions: number;
      evaluatedCount: number;
      pendingCount: number;
    }>;
    modules: string[];
    assignments: Array<{
      id: string;
      title: string;
      moduleName: string;
      cycleId: string | null;
      cycleName: string;
      maxMarks: number;
      deadline: string | null;
    }>;
    batches: Array<{
      id: string;
      name: string;
      cycleNumber: number;
    }>;
  };
}

interface AdminSubmissionsWorkspaceProps {
  externalCycleId: string;
  focusSubmissionId?: string | null;
  onClearFocusSubmission?: () => void;
  onPreviewDocument?: (doc: PreviewableDocument) => void;
  onEvaluationSaved: () => Promise<void> | void;
}

export function AdminSubmissionsWorkspace({
  externalCycleId,
  focusSubmissionId,
  onClearFocusSubmission,
  onPreviewDocument,
  onEvaluationSaved,
}: AdminSubmissionsWorkspaceProps) {
  const [categoryMode, setCategoryMode] =
    useState<SubmissionCategoryMode>("ALL");
  const [studentIdFilter, setStudentIdFilter] = useState("ALL");
  const [moduleNameFilter, setModuleNameFilter] = useState("ALL");
  const [assignmentIdFilter, setAssignmentIdFilter] = useState("ALL");
  const [batchIdFilter, setBatchIdFilter] = useState(externalCycleId || "ALL");
  const [statusFilter, setStatusFilter] =
    useState<SubmissionFilterStatus>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [moduleListPage, setModuleListPage] = useState(1);

  const [data, setData] = useState<AdminSubmissionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [gradeDrafts, setGradeDrafts] = useState<
    Record<
      string,
      {
        status: "PENDING_REVIEW" | "GRADED" | "NEEDS_REVISION";
        marks: string;
        feedback: string;
      }
    >
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [inspectItem, setInspectItem] =
    useState<AdminCategorizedSubmissionItem | null>(null);
  const [evaluateModalItem, setEvaluateModalItem] =
    useState<AdminCategorizedSubmissionItem | null>(null);
  const [cardFeedback, setCardFeedback] = useState<
    Record<string, { type: "ok" | "err"; text: string }>
  >({});
  const [floatingToast, setFloatingToast] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const reqSeqRef = useRef(0);

  useEffect(() => {
    setBatchIdFilter(externalCycleId || "ALL");
    setPage(1);
  }, [externalCycleId]);

  const fetchSubmissions = useCallback(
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
          studentId: studentIdFilter,
          moduleName: moduleNameFilter,
          assignmentId: assignmentIdFilter,
          cycleId: batchIdFilter,
          status: statusFilter,
          search: searchQuery.trim(),
        });
        const res = await fetch(
          `/api/admin/training/submissions?${qs.toString()}`,
          {
            cache: "no-store",
            headers: { "Cache-Control": "no-cache" },
          }
        );
        if (!res.ok) {
          throw new Error("Unable to load student assignment submissions.");
        }
        const json = (await res.json()) as AdminSubmissionsResponse;
        if (seq !== reqSeqRef.current) return;

        setData(json);
        setGradeDrafts((prev) => {
          const next = { ...prev };
          for (const s of json.items) {
            if (s.is_missing || s.status === "NOT_SUBMITTED") continue;
            next[s.id] =
              silent && prev[s.id]
                ? prev[s.id]
                : {
                    status: s.status,
                    marks: s.marks !== null ? String(s.marks) : "",
                    feedback: s.feedback || "",
                  };
          }
          return next;
        });
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load student assignment submissions."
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
      studentIdFilter,
      moduleNameFilter,
      assignmentIdFilter,
      batchIdFilter,
      statusFilter,
      searchQuery,
    ]
  );

  useEffect(() => {
    void fetchSubmissions(false);
  }, [fetchSubmissions]);

  const refreshSilently = useCallback(
    () => fetchSubmissions(true),
    [fetchSubmissions]
  );

  useAutoRefresh(
    refreshSilently,
    5000,
    !savingId && !inspectItem && !evaluateModalItem
  );

  useEffect(() => {
    if (!focusSubmissionId || !data?.items) return;
    const match = data.items.find((i) => i.id === focusSubmissionId);
    if (match) {
      setInspectItem(match);
      onClearFocusSubmission?.();
    }
  }, [focusSubmissionId, data?.items, onClearFocusSubmission]);

  const broadcastSync = () => {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
      return;
    }
    try {
      const ch = new BroadcastChannel(TRAINING_BROADCAST_CHANNEL);
      ch.postMessage({ type: "TRAINING_UPDATED", ts: Date.now() });
      ch.close();
    } catch {
      // Ignore broadcast channel errors
    }
  };

  const showToast = useCallback((type: "ok" | "err", text: string) => {
    setFloatingToast({ type, text });
    window.setTimeout(() => {
      setFloatingToast((curr) => (curr?.text === text ? null : curr));
    }, 5000);
  }, []);

  const submitEvaluation = async (
    item: AdminCategorizedSubmissionItem,
    explicitDraft?: {
      status: "PENDING_REVIEW" | "GRADED" | "NEEDS_REVISION";
      marks: string;
      feedback: string;
    }
  ) => {
    if (item.is_missing || savingId) return;
    const rawDraft = explicitDraft ??
      gradeDrafts[item.id] ?? {
        status: item.status === "NOT_SUBMITTED" ? "GRADED" : item.status,
        marks: item.marks !== null ? String(item.marks) : "",
        feedback: item.feedback || "",
      };

    const trimmedMarks = rawDraft.marks.trim();
    const trimmedFeedback = rawDraft.feedback.trim();
    const effectiveStatus =
      rawDraft.status === "PENDING_REVIEW" && trimmedMarks !== ""
        ? "GRADED"
        : rawDraft.status;

    if (effectiveStatus === "GRADED") {
      if (trimmedMarks === "") {
        const msg = `Please enter marks (0–${item.max_marks}) to mark this submission as Evaluated.`;
        setError(msg);
        setCardFeedback((prev) => ({
          ...prev,
          [item.id]: { type: "err", text: msg },
        }));
        showToast("err", msg);
        return;
      }
      const parsed = Number(trimmedMarks);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > item.max_marks) {
        const msg = `Marks must be a whole number between 0 and ${item.max_marks}.`;
        setError(msg);
        setCardFeedback((prev) => ({
          ...prev,
          [item.id]: { type: "err", text: msg },
        }));
        showToast("err", msg);
        return;
      }
    }

    setSavingId(item.id);
    setError(null);
    setNotice(null);
    setCardFeedback((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });

    try {
      const res = await fetch(`/api/admin/training/submissions/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          status: effectiveStatus,
          marks: trimmedMarks === "" ? null : Number(trimmedMarks),
          feedback: trimmedFeedback,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Unable to save evaluation.");
      }

      const savedSub = json.submission as {
        status: "PENDING_REVIEW" | "GRADED" | "NEEDS_REVISION";
        marks: number | null;
        feedback: string | null;
        graded_by: string | null;
        graded_at: string | null;
      };

      setGradeDrafts((prev) => ({
        ...prev,
        [item.id]: {
          status: savedSub.status,
          marks: savedSub.marks !== null ? String(savedSub.marks) : "",
          feedback: savedSub.feedback || "",
        },
      }));

      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((row) =>
                row.id === item.id
                  ? {
                      ...row,
                      status: savedSub.status,
                      marks: savedSub.marks,
                      feedback: savedSub.feedback,
                      graded_by: savedSub.graded_by,
                      graded_at: savedSub.graded_at,
                    }
                  : row
              ),
            }
          : prev
      );

      const okMsg = `Evaluation saved for ${item.student_name}${
        item.student_registration_id ? ` (${item.student_registration_id})` : ""
      }.`;
      setNotice(okMsg);
      setCardFeedback((prev) => ({
        ...prev,
        [item.id]: { type: "ok", text: okMsg },
      }));
      showToast("ok", okMsg);
      broadcastSync();

      if (evaluateModalItem?.id === item.id) {
        setEvaluateModalItem(null);
      }

      if (inspectItem?.id === item.id) {
        setInspectItem((prev) =>
          prev
            ? {
                ...prev,
                status: savedSub.status,
                marks: savedSub.marks,
                feedback: savedSub.feedback,
                graded_by: savedSub.graded_by,
                graded_at: savedSub.graded_at,
              }
            : null
        );
      }

      await Promise.all([
        fetchSubmissions(true),
        Promise.resolve(onEvaluationSaved()),
      ]);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Unable to grade submission.";
      setError(msg);
      setCardFeedback((prev) => ({
        ...prev,
        [item.id]: { type: "err", text: msg },
      }));
      showToast("err", msg);
    } finally {
      setSavingId(null);
    }
  };

  const openEvaluateModal = (item: AdminCategorizedSubmissionItem) => {
    if (item.is_missing) return;
    setGradeDrafts((prev) => {
      const existing = prev[item.id];
      return {
        ...prev,
        [item.id]: {
          status:
            existing?.status && existing.status !== "PENDING_REVIEW"
              ? existing.status
              : item.status === "NEEDS_REVISION"
                ? "NEEDS_REVISION"
                : "GRADED",
          marks:
            existing?.marks !== undefined
              ? existing.marks
              : item.marks !== null
                ? String(item.marks)
                : "",
          feedback:
            existing?.feedback !== undefined
              ? existing.feedback
              : item.feedback || "",
        },
      };
    });
    setEvaluateModalItem(item);
  };

  const handleSaveEvaluation = async (item: AdminCategorizedSubmissionItem) => {
    if (item.is_missing || savingId) return;
    const draft = gradeDrafts[item.id] ?? {
      status: item.status === "NOT_SUBMITTED" ? "GRADED" : item.status,
      marks: item.marks !== null ? String(item.marks) : "",
      feedback: item.feedback || "",
    };

    // If the submission is still Under Review and no inline edits were entered yet,
    // clicking Evaluate opens the dedicated evaluation modal defaulted to Evaluated (Graded).
    if (
      item.status === "PENDING_REVIEW" &&
      draft.status === "PENDING_REVIEW" &&
      draft.marks.trim() === "" &&
      draft.feedback.trim() === ""
    ) {
      openEvaluateModal(item);
      return;
    }

    await submitEvaluation(item, draft);
  };

  const resetAllFilters = () => {
    setStudentIdFilter("ALL");
    setModuleNameFilter("ALL");
    setAssignmentIdFilter("ALL");
    setBatchIdFilter(externalCycleId || "ALL");
    setStatusFilter("ALL");
    setSearchQuery("");
    setPage(1);
    setModuleListPage(1);
  };

  const studentOptions: SearchableFilterOption[] = useMemo(
    () =>
      (data?.dropdownOptions.students ?? []).map((s) => ({
        id: s.id,
        label: s.name,
        badge: s.registrationId,
        sublabel: `${s.cycleName} · ${s.totalSubmissions} submitted · ${s.evaluatedCount} evaluated`,
        searchText: `${s.name} ${s.registrationId} ${s.email} ${s.cycleName}`,
      })),
    [data?.dropdownOptions.students]
  );

  const moduleOptions: SearchableFilterOption[] = useMemo(
    () =>
      (data?.dropdownOptions.modules ?? []).map((m) => ({
        id: m,
        label: m,
        searchText: m,
      })),
    [data?.dropdownOptions.modules]
  );

  const assignmentOptions: SearchableFilterOption[] = useMemo(
    () =>
      (data?.dropdownOptions.assignments ?? []).map((a) => ({
        id: a.id,
        label: a.title,
        badge: a.moduleName,
        sublabel: `${a.cycleName} · Max ${a.maxMarks} marks`,
        searchText: `${a.title} ${a.moduleName} ${a.cycleName}`,
      })),
    [data?.dropdownOptions.assignments]
  );

  const batchOptions: SearchableFilterOption[] = useMemo(
    () =>
      (data?.dropdownOptions.batches ?? []).map((b) => ({
        id: b.id,
        label: b.name,
        badge: `Cycle #${b.cycleNumber}`,
        searchText: `${b.name} ${b.cycleNumber}`,
      })),
    [data?.dropdownOptions.batches]
  );

  const paginatedModules = useMemo(
    () => paginateList(data?.moduleSummaries ?? [], moduleListPage, 5),
    [data?.moduleSummaries, moduleListPage]
  );

  const stats = data?.stats ?? {
    totalSubmissions: 0,
    underReview: 0,
    evaluated: 0,
    lateSubmissions: 0,
    notSubmitted: 0,
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0e1118] p-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Student Assignment Submissions
          </p>
          <h2 className="mt-0.5 text-lg font-bold text-white">
            Categorized Submissions &amp; Grading Desk
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Organize and evaluate submissions by Student, Module, Assignment, or
            Batch with live student dashboard sync.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={resetAllFilters}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.08]"
          >
            Reset Filters
          </button>
          <button
            type="button"
            onClick={() => void fetchSubmissions(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Overview Statistics Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Total Submissions
          </p>
          <p className="mt-1.5 text-2xl font-bold text-white">
            {stats.totalSubmissions}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-400/20 bg-[#0e1118] p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-amber-300">
            Under Review
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-300">
            {stats.underReview}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-400/20 bg-[#0e1118] p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-300">
            Evaluated
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-300">
            {stats.evaluated}
          </p>
        </div>
        <div className="rounded-2xl border border-orange-400/20 bg-[#0e1118] p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-orange-300">
            Late Submissions
          </p>
          <p className="mt-1.5 text-2xl font-bold text-orange-300">
            {stats.lateSubmissions}
          </p>
        </div>
        <div className="rounded-2xl border border-rose-400/20 bg-[#0e1118] p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-rose-300">
            Not Submitted
          </p>
          <p className="mt-1.5 text-2xl font-bold text-rose-300">
            {stats.notSubmitted}
          </p>
        </div>
      </div>

      {/* Categorization Mode Switcher & Searchable Dropdowns */}
      <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "ALL", label: "All Categories", icon: FolderGit2 },
                { key: "STUDENT", label: "Student-wise", icon: Users },
                { key: "MODULE", label: "Module-wise", icon: Layers },
                { key: "ASSIGNMENT", label: "Assignment-wise", icon: BookOpen },
                { key: "BATCH", label: "Batch-wise", icon: FileText },
              ] as const
            ).map((mode) => {
              const Icon = mode.icon;
              const active = categoryMode === mode.key;
              return (
                <button
                  key={mode.key}
                  type="button"
                  onClick={() => {
                    setCategoryMode(mode.key);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-amber-400 text-slate-950"
                      : "border border-white/10 bg-[#090a0f] text-slate-300 hover:bg-white/[0.06]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search student, PERFIONIX ID, repo..."
              className="w-full rounded-xl border border-white/10 bg-[#090a0f] py-2 pl-9 pr-8 text-xs text-white placeholder-slate-500 focus:border-amber-400/60 focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setPage(1);
                }}
                aria-label="Clear submission search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Searchable Filter Dropdowns (Expandable without overlap) */}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5 items-start">
          <SearchableFilterDropdown
            label="Select Student"
            allLabel="All Students"
            options={studentOptions}
            selectedId={studentIdFilter}
            onSelect={(id) => {
              setStudentIdFilter(id);
              setPage(1);
            }}
            searchPlaceholder="Search name, PERFIONIX ID..."
            nounPlural="students"
          />

          <SearchableFilterDropdown
            label="Select Module"
            allLabel="All Modules"
            options={moduleOptions}
            selectedId={moduleNameFilter}
            onSelect={(id) => {
              setModuleNameFilter(id);
              setPage(1);
            }}
            searchPlaceholder="Search module..."
            nounPlural="modules"
          />

          <SearchableFilterDropdown
            label="Select Assignment"
            allLabel="All Assignments"
            options={assignmentOptions}
            selectedId={assignmentIdFilter}
            onSelect={(id) => {
              setAssignmentIdFilter(id);
              setPage(1);
            }}
            searchPlaceholder="Search assignment..."
            nounPlural="assignments"
          />

          <SearchableFilterDropdown
            label="Select Batch"
            allLabel="All Batches"
            options={batchOptions}
            selectedId={batchIdFilter}
            onSelect={(id) => {
              setBatchIdFilter(id);
              setPage(1);
            }}
            searchPlaceholder="Search batch..."
            nounPlural="batches"
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Submission Status
            </span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as SubmissionFilterStatus);
                setPage(1);
              }}
              className="w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs font-medium text-white focus:border-amber-400/60 focus:outline-none"
            >
              <option value="ALL">All Submissions</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="EVALUATED">Evaluated</option>
              <option value="LATE_SUBMISSION">Late Submission</option>
              <option value="NOT_SUBMITTED">Not Submitted</option>
            </select>
          </div>
        </div>
      </div>

      {/* Module-wise Submission Breakdown (Paginated 5/page) */}
      {(categoryMode === "MODULE" || categoryMode === "ALL") &&
      (data?.moduleSummaries.length ?? 0) > 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">
                Module-wise Submission Summary
              </h3>
              <p className="text-[11px] text-slate-400">
                Click any module row to filter student submissions for that
                module.
              </p>
            </div>
            {moduleNameFilter !== "ALL" ? (
              <button
                type="button"
                onClick={() => {
                  setModuleNameFilter("ALL");
                  setPage(1);
                }}
                className="text-xs font-semibold text-amber-300 hover:underline"
              >
                Clear module filter
              </button>
            ) : null}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {paginatedModules.items.map((mod) => {
              const selected = moduleNameFilter === mod.moduleName;
              return (
                <button
                  key={mod.moduleName}
                  type="button"
                  onClick={() => {
                    setModuleNameFilter(selected ? "ALL" : mod.moduleName);
                    setPage(1);
                  }}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    selected
                      ? "border-amber-400/60 bg-amber-400/10"
                      : "border-white/10 bg-[#090a0f] hover:border-white/25"
                  }`}
                >
                  <p className="truncate text-xs font-bold text-white">
                    {mod.moduleName}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {mod.assignmentsCount}{" "}
                    {mod.assignmentsCount === 1 ? "assignment" : "assignments"}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">
                      {mod.totalSubmissions} sub
                    </span>
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                      {mod.evaluated} eval
                    </span>
                    {mod.lateSubmissions > 0 ? (
                      <span className="rounded bg-orange-500/15 px-1.5 py-0.5 text-orange-300">
                        {mod.lateSubmissions} late
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          <CompactPaginationBar
            page={paginatedModules.pagination.page}
            totalPages={paginatedModules.pagination.totalPages}
            totalItems={paginatedModules.pagination.totalItems}
            rangeStart={paginatedModules.pagination.rangeStart}
            rangeEnd={paginatedModules.pagination.rangeEnd}
            nounPlural="modules"
            onPageChange={(p) => setModuleListPage(p)}
          />
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Categorized Submissions List (Server-Paginated 5 per page, Fixed Card Dimensions) */}
      {loading && !data ? (
        <div className="flex items-center justify-center rounded-2xl border border-white/10 bg-[#0e1118] py-14 text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-300" />
          <span className="text-sm">Loading submissions...</span>
        </div>
      ) : (data?.items.length ?? 0) === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-10 text-center text-sm text-slate-400">
          No assignment submission records match the selected category or
          filters.
        </div>
      ) : (
        <div className="space-y-4">
          {data!.items.map((item) => {
            const draft = gradeDrafts[item.id] ?? {
              status: item.status === "NOT_SUBMITTED" ? "GRADED" : item.status,
              marks: item.marks !== null ? String(item.marks) : "",
              feedback: item.feedback || "",
            };
            const statusBadgeClass =
              item.status === "NOT_SUBMITTED"
                ? "border-rose-400/35 bg-rose-400/15 text-rose-300"
                : item.status === "GRADED"
                  ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
                  : item.status === "NEEDS_REVISION"
                    ? "border-orange-400/35 bg-orange-400/15 text-orange-300"
                    : "border-amber-400/35 bg-amber-400/15 text-amber-300";

            return (
              <div
                key={item.id}
                className="flex flex-col rounded-2xl border border-white/10 bg-[#0e1118] p-5"
              >
                {/* Fixed Card Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">
                        {item.student_name}
                      </span>
                      <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
                        {item.student_registration_id || item.student_id}
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-slate-300">
                        {item.cycle_name}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold text-amber-200">
                      {item.assignment_title}{" "}
                      <span className="text-xs font-normal text-slate-400">
                        ({item.module_name} · Max {item.max_marks} marks)
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {item.is_late && !item.is_missing ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/35 bg-orange-400/15 px-2.5 py-0.5 text-[10px] font-semibold text-orange-300">
                        <AlertTriangle className="h-3 w-3" />
                        <span>Late Submission</span>
                      </span>
                    ) : null}
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeClass}`}
                    >
                      {getSubmissionStatusLabel(item.status, item.is_late)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setInspectItem(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>View Submission</span>
                    </button>
                  </div>
                </div>

                {/* Fixed-Height Internal Scrollable Body */}
                <div className="perfionix-scrollbar my-3 h-36 overflow-y-auto overflow-x-hidden rounded-xl border border-white/10 bg-[#090a0f] p-3.5 space-y-2.5 text-xs">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <p className="text-slate-400">
                      Submitted:{" "}
                      <span className="text-slate-200">
                        {item.submitted_at
                          ? `${formatIsoToIstDdMmYyyy(item.submitted_at)}, ${formatIsoToIst12HourTime(item.submitted_at)} IST`
                          : "Not submitted yet"}
                      </span>
                    </p>
                    <p className="text-slate-400">
                      Deadline:{" "}
                      <span className="text-slate-200">
                        {item.deadline
                          ? `${formatIsoToIstDdMmYyyy(item.deadline)}, ${formatIsoToIst12HourTime(item.deadline)} IST`
                          : "No deadline"}
                      </span>
                    </p>
                  </div>

                  {item.github_url ? (
                    <div className="space-y-1">
                      <a
                        href={item.github_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-start gap-1.5 break-all font-mono text-cyan-300 hover:underline"
                      >
                        <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{item.github_url}</span>
                      </a>
                      <p className="text-[11px] text-slate-400">
                        Branch: <span className="text-slate-200">{item.branch_name || "main"}</span>
                      </p>
                    </div>
                  ) : (
                    <p className="text-slate-400">
                      Student has not submitted a repository for this assignment yet.
                    </p>
                  )}

                  {item.note ? (
                    <p className="whitespace-pre-wrap break-words text-slate-300">
                      <span className="font-semibold text-slate-400">Student Note:</span>{" "}
                      {item.note}
                    </p>
                  ) : null}

                  {item.attachments.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] font-semibold text-slate-400">
                        Assignment Docs:
                      </span>
                      {item.attachments.map((att) => (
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
                          <span className="max-w-[160px] truncate">
                            {att.display_name}
                          </span>
                          <span className="text-slate-500">
                            ({formatFileSize(att.file_size_bytes)})
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {item.feedback ? (
                    <p className="whitespace-pre-wrap break-words rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2 text-emerald-200">
                      <span className="font-semibold">Current Feedback:</span>{" "}
                      {item.feedback}
                    </p>
                  ) : null}
                </div>

                {/* Fixed Evaluation Action Row */}
                {!item.is_missing ? (
                  <div className="space-y-2 pt-1">
                    <div className="grid gap-3 md:grid-cols-12">
                      <div className="md:col-span-3">
                        <label className="block text-[11px] font-medium text-slate-400">
                          Evaluation Status
                        </label>
                        <select
                          value={draft.status}
                          onChange={(e) =>
                            setGradeDrafts((prev) => ({
                              ...prev,
                              [item.id]: {
                                ...draft,
                                status: e.target.value as
                                  | "PENDING_REVIEW"
                                  | "GRADED"
                                  | "NEEDS_REVISION",
                              },
                            }))
                          }
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400/60 focus:outline-none"
                        >
                          <option value="GRADED">Evaluated (Graded)</option>
                          <option value="NEEDS_REVISION">Needs Revision</option>
                          <option value="PENDING_REVIEW">Under Review</option>
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-400">
                          Marks (0–{item.max_marks})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={item.max_marks}
                          value={draft.marks}
                          onChange={(e) => {
                            const val = e.target.value;
                            setGradeDrafts((prev) => ({
                              ...prev,
                              [item.id]: {
                                ...draft,
                                marks: val,
                                status:
                                  val.trim() !== "" &&
                                  draft.status === "PENDING_REVIEW"
                                    ? "GRADED"
                                    : draft.status,
                              },
                            }));
                          }}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400/60 focus:outline-none"
                        />
                      </div>
                      <div className="md:col-span-5">
                        <label className="block text-[11px] font-medium text-slate-400">
                          Mentor Feedback
                        </label>
                        <input
                          type="text"
                          value={draft.feedback}
                          onChange={(e) =>
                            setGradeDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...draft, feedback: e.target.value },
                            }))
                          }
                          placeholder="Constructive review notes & feedback..."
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400/60 focus:outline-none"
                        />
                      </div>
                      <div className="flex items-end md:col-span-2">
                        <button
                          type="button"
                          disabled={savingId === item.id}
                          onClick={() => void handleSaveEvaluation(item)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                        >
                          {savingId === item.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {savingId === item.id ? "Saving..." : "Evaluate"}
                          </span>
                        </button>
                      </div>
                    </div>

                    {cardFeedback[item.id] ? (
                      <div
                        className={`rounded-lg border px-3 py-2 text-[11px] ${
                          cardFeedback[item.id].type === "ok"
                            ? "border-emerald-500/35 bg-emerald-950/30 text-emerald-200"
                            : "border-rose-500/35 bg-rose-950/30 text-rose-200"
                        }`}
                      >
                        {cardFeedback[item.id].text}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}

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

      {/* View Submission Detail Modal */}
      {inspectItem ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Submission Details
                </p>
                <h3 className="text-base font-bold text-white">
                  {inspectItem.assignment_title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                className="rounded-lg border border-white/10 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="perfionix-scrollbar max-h-[68vh] overflow-y-auto p-5 space-y-4 text-xs">
              <div className="grid gap-3 rounded-xl border border-white/10 bg-[#090a0f] p-4 sm:grid-cols-2">
                <div>
                  <span className="text-slate-400">Student:</span>{" "}
                  <span className="font-semibold text-white">
                    {inspectItem.student_name}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Registration ID:</span>{" "}
                  <span className="font-mono font-semibold text-cyan-200">
                    {inspectItem.student_registration_id || inspectItem.student_id}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Batch:</span>{" "}
                  <span className="text-slate-200">{inspectItem.cycle_name}</span>
                </div>
                <div>
                  <span className="text-slate-400">Module:</span>{" "}
                  <span className="text-slate-200">{inspectItem.module_name}</span>
                </div>
                <div>
                  <span className="text-slate-400">Submitted At:</span>{" "}
                  <span className="text-slate-200">
                    {inspectItem.submitted_at
                      ? `${formatIsoToIstDdMmYyyy(inspectItem.submitted_at)}, ${formatIsoToIst12HourTime(inspectItem.submitted_at)} IST`
                      : "Not submitted"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Deadline:</span>{" "}
                  <span className="text-slate-200">
                    {inspectItem.deadline
                      ? `${formatIsoToIstDdMmYyyy(inspectItem.deadline)}, ${formatIsoToIst12HourTime(inspectItem.deadline)} IST`
                      : "Open"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Score:</span>{" "}
                  <span className="font-semibold text-amber-300">
                    {inspectItem.marks !== null
                      ? `${inspectItem.marks} / ${inspectItem.max_marks}`
                      : `Pending (Max ${inspectItem.max_marks})`}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Status:</span>{" "}
                  <span className="font-semibold text-white">
                    {getSubmissionStatusLabel(inspectItem.status, inspectItem.is_late)}
                  </span>
                </div>
              </div>

              {inspectItem.github_url ? (
                <div className="rounded-xl border border-white/10 bg-[#090a0f] p-4 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    GitHub Repository
                  </p>
                  <a
                    href={inspectItem.github_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-start gap-1.5 break-all font-mono text-cyan-300 hover:underline"
                  >
                    <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{inspectItem.github_url}</span>
                  </a>
                  <p className="text-slate-400">
                    Branch:{" "}
                    <span className="text-slate-200">
                      {inspectItem.branch_name || "main"}
                    </span>
                  </p>
                </div>
              ) : null}

              {inspectItem.note ? (
                <div className="rounded-xl border border-white/10 bg-[#090a0f] p-4 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Student Notes
                  </p>
                  <p className="whitespace-pre-wrap break-words text-slate-200">
                    {inspectItem.note}
                  </p>
                </div>
              ) : null}

              {inspectItem.feedback ? (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    Mentor Feedback
                  </p>
                  <p className="whitespace-pre-wrap break-words text-emerald-100">
                    {inspectItem.feedback}
                  </p>
                </div>
              ) : null}

              {inspectItem.attachments.length > 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#090a0f] p-4 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Assignment Documents
                  </p>
                  <div className="space-y-1.5">
                    {inspectItem.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2"
                      >
                        <span className="truncate font-medium text-white">
                          {att.display_name} ({formatFileSize(att.file_size_bytes)})
                        </span>
                        <div className="flex items-center gap-2">
                          {att.file_extension === "pdf" ? (
                            <button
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
                              className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2 py-1 text-[11px] text-amber-200 hover:bg-white/10"
                            >
                              <Eye className="h-3 w-3" />
                              <span>Preview</span>
                            </button>
                          ) : null}
                          <a
                            href={att.download_url}
                            className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2 py-1 text-[11px] text-cyan-200 hover:bg-white/10"
                          >
                            <Download className="h-3 w-3" />
                            <span>Download</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-white/10 px-5 py-3">
              {!inspectItem.is_missing ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = inspectItem;
                    setInspectItem(null);
                    openEvaluateModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Evaluate Assignment</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Evaluate Assignment Modal */}
      {evaluateModalItem ? (() => {
        const modalDraft = gradeDrafts[evaluateModalItem.id] ?? {
          status:
            evaluateModalItem.status === "NEEDS_REVISION"
              ? "NEEDS_REVISION"
              : "GRADED",
          marks:
            evaluateModalItem.marks !== null
              ? String(evaluateModalItem.marks)
              : "",
          feedback: evaluateModalItem.feedback || "",
        };

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Evaluate Assignment
                  </p>
                  <h3 className="text-base font-bold text-white">
                    {evaluateModalItem.assignment_title}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {evaluateModalItem.student_name} ·{" "}
                    <span className="font-mono text-cyan-200">
                      {evaluateModalItem.student_registration_id ||
                        evaluateModalItem.student_id}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEvaluateModalItem(null)}
                  className="rounded-lg border border-white/10 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitEvaluation(evaluateModalItem, modalDraft);
                }}
                className="space-y-4 p-5 text-xs"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block font-medium text-slate-300">
                      Evaluation Status *
                    </label>
                    <select
                      value={modalDraft.status}
                      onChange={(e) =>
                        setGradeDrafts((prev) => ({
                          ...prev,
                          [evaluateModalItem.id]: {
                            ...modalDraft,
                            status: e.target.value as
                              | "PENDING_REVIEW"
                              | "GRADED"
                              | "NEEDS_REVISION",
                          },
                        }))
                      }
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="GRADED">Evaluated (Graded)</option>
                      <option value="NEEDS_REVISION">Needs Revision</option>
                      <option value="PENDING_REVIEW">Under Review</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-300">
                      Marks (0–{evaluateModalItem.max_marks}){" "}
                      {modalDraft.status === "GRADED" ? "*" : ""}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={evaluateModalItem.max_marks}
                      autoFocus
                      value={modalDraft.marks}
                      onChange={(e) =>
                        setGradeDrafts((prev) => ({
                          ...prev,
                          [evaluateModalItem.id]: {
                            ...modalDraft,
                            marks: e.target.value,
                          },
                        }))
                      }
                      placeholder={`e.g. ${Math.round(evaluateModalItem.max_marks * 0.9)}`}
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-300">
                    Mentor Feedback
                  </label>
                  <textarea
                    rows={4}
                    value={modalDraft.feedback}
                    onChange={(e) =>
                      setGradeDrafts((prev) => ({
                        ...prev,
                        [evaluateModalItem.id]: {
                          ...modalDraft,
                          feedback: e.target.value,
                        },
                      }))
                    }
                    placeholder="Write constructive feedback, score explanation, or revision notes..."
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                {cardFeedback[evaluateModalItem.id]?.type === "err" ? (
                  <div className="rounded-lg border border-rose-500/35 bg-rose-950/35 px-3 py-2 text-rose-200">
                    {cardFeedback[evaluateModalItem.id].text}
                  </div>
                ) : null}

                <div className="flex items-center justify-end gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => setEvaluateModalItem(null)}
                    className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingId === evaluateModalItem.id}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                  >
                    {savingId === evaluateModalItem.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {savingId === evaluateModalItem.id
                        ? "Saving Evaluation..."
                        : "Save Evaluation"}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })() : null}

      {/* Floating Bottom-Right Toast */}
      {floatingToast ? (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-2xl ${
            floatingToast.type === "ok"
              ? "border-emerald-400/45 bg-[#0e1613] text-emerald-200"
              : "border-rose-500/45 bg-[#1a0d12] text-rose-200"
          }`}
        >
          <span>{floatingToast.text}</span>
          <button
            type="button"
            onClick={() => setFloatingToast(null)}
            className="text-slate-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
