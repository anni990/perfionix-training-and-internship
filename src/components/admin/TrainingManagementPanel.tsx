"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Eye,
  FolderGit2,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { TRAINING_MODULES } from "@/lib/student-portal";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";

interface CycleItem {
  id: string;
  cycle_number: number;
  name: string;
  max_limit: number;
  is_open: boolean;
}

interface AdminAssignment {
  id: string;
  cycle_id: string | null;
  cycle_name: string;
  title: string;
  description: string;
  module_name: string;
  published_at: string;
  deadline: string | null;
  max_marks: number;
  is_published: boolean;
  total_submissions: number;
  pending_review_count: number;
  graded_count: number;
}

interface AdminSubmission {
  id: string;
  assignment_id: string;
  assignment_title: string;
  module_name: string;
  max_marks: number;
  cycle_name: string;
  student_id: string;
  student_name: string;
  student_email: string;
  github_url: string;
  branch_name: string;
  note: string | null;
  status: "PENDING_REVIEW" | "GRADED" | "NEEDS_REVISION";
  marks: number | null;
  feedback: string | null;
  graded_by: string | null;
  submitted_at: string;
  graded_at: string | null;
}

interface AdminDoubt {
  id: string;
  student_id: string;
  student_name: string;
  student_email: string;
  cycle_id: string | null;
  cycle_name: string;
  module_name: string | null;
  assignment_title: string | null;
  title: string;
  description: string;
  has_screenshot: boolean;
  screenshot_api_url: string | null;
  status: "PENDING" | "RESOLVED";
  resolved_at: string | null;
  created_at: string;
  replies: Array<{
    id: string;
    author_role: string;
    author_name: string;
    message: string;
    created_at: string;
  }>;
}

interface AdminMeeting {
  id: string;
  cycle_id: string | null;
  cycle_name: string;
  title: string;
  topic: string;
  meeting_date_ist: string;
  date_label_ist: string;
  day_name_ist: string;
  start_time_ist: string;
  end_time_ist: string;
  meeting_link: string;
  instructor_name: string;
  is_active: boolean;
}

type TabKey = "assignments" | "submissions" | "doubts" | "meetings";

export function TrainingManagementPanel() {
  const [activeTab, setActiveTab] = useState<TabKey>("assignments");
  const [selectedCycleId, setSelectedCycleId] = useState<string>("");
  const [cycles, setCycles] = useState<CycleItem[]>([]);
  const [assignments, setAssignments] = useState<AdminAssignment[]>([]);
  const [submissions, setSubmissions] = useState<AdminSubmission[]>([]);
  const [doubts, setDoubts] = useState<AdminDoubt[]>([]);
  const [meetings, setMeetings] = useState<AdminMeeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Assignment form state
  const [aCycleId, setACycleId] = useState("");
  const [aTitle, setATitle] = useState("");
  const [aModule, setAModule] = useState<string>(TRAINING_MODULES[0]);
  const [aDescription, setADescription] = useState("");
  const [aDeadline, setADeadline] = useState("");
  const [aMaxMarks, setAMaxMarks] = useState("100");

  // Grading drafts keyed by submission ID
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<string, { marks: string; feedback: string; status: AdminSubmission["status"] }>
  >({});

  // Doubt reply drafts keyed by doubt ID
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  // Meeting form state
  const [mCycleId, setMCycleId] = useState("");
  const [mTitle, setMTitle] = useState("");
  const [mTopic, setMTopic] = useState("");
  const [mDateIst, setMDateIst] = useState("");
  const [mStartIst, setMStartIst] = useState("19:00");
  const [mEndIst, setMEndIst] = useState("20:30");
  const [mLink, setMLink] = useState("");
  const [mInstructor, setMInstructor] = useState("Perfionix AI Mentor");

  const fetchOverview = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const qs = selectedCycleId
        ? `?cycleId=${encodeURIComponent(selectedCycleId)}`
        : "";
      const res = await fetch(`/api/admin/training/overview${qs}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Unable to load training workspace.");
      const data = await res.json();
      setCycles(data.cycles || []);
      setAssignments(data.assignments || []);
      setSubmissions(data.submissions || []);
      setDoubts(data.doubts || []);
      setMeetings(data.meetings || []);

      if (data.cycles?.length > 0) {
        setACycleId((prev) => prev || data.cycles[0].id);
        setMCycleId((prev) => prev || data.cycles[0].id);
      }

      setGradeDrafts((prev) => {
        const next: Record<
          string,
          { marks: string; feedback: string; status: AdminSubmission["status"] }
        > = {};
        for (const s of (data.submissions || []) as AdminSubmission[]) {
          next[s.id] =
            silent && prev[s.id]
              ? prev[s.id]
              : {
                  marks: s.marks !== null ? String(s.marks) : "",
                  feedback: s.feedback || "",
                  status: s.status,
                };
        }
        return next;
      });
    } catch (e) {
      if (!silent) {
        setError(e instanceof Error ? e.message : "Failed to load data.");
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [selectedCycleId]);

  useEffect(() => {
    void fetchOverview(false);
  }, [fetchOverview]);

  const refreshOverviewSilently = useCallback(
    () => fetchOverview(true),
    [fetchOverview]
  );

  useAutoRefresh(
    refreshOverviewSilently,
    5000,
    !previewImageUrl && !busyKey
  );

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey("create-assignment");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/training/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cycleId: aCycleId,
          title: aTitle,
          moduleName: aModule,
          description: aDescription,
          deadline: aDeadline || null,
          maxMarks: Number(aMaxMarks) || 100,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed to publish assignment.");
      setATitle("");
      setADescription("");
      setADeadline("");
      setNotice("Assignment published for selected batch.");
      await fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create assignment.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    if (busyKey) return;
    setBusyKey(`del-a-${id}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/training/assignments/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete assignment.");
      setNotice("Assignment removed.");
      await fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveGrade = async (sub: AdminSubmission) => {
    if (busyKey) return;
    const draft = gradeDrafts[sub.id];
    if (!draft) return;
    setBusyKey(`grade-${sub.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/training/submissions/${sub.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: draft.status,
          marks: draft.marks === "" ? null : Number(draft.marks),
          feedback: draft.feedback,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Unable to save evaluation.");
      setNotice(`Evaluation saved for ${sub.student_name}.`);
      await fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to grade submission.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDoubtReply = async (
    doubtId: string,
    markStatus?: "PENDING" | "RESOLVED"
  ) => {
    if (busyKey) return;
    setBusyKey(`doubt-${doubtId}`);
    setError(null);
    setNotice(null);
    try {
      const replyMessage = (replyDrafts[doubtId] || "").trim();
      const res = await fetch(`/api/admin/training/doubts/${doubtId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          replyMessage: replyMessage || undefined,
          status: markStatus,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Unable to update doubt.");
      if (replyMessage) {
        setReplyDrafts((prev) => ({ ...prev, [doubtId]: "" }));
      }
      setNotice("Doubt updated successfully.");
      await fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Doubt update failed.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey("create-meeting");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/training/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cycleId: mCycleId,
          title: mTitle,
          topic: mTopic,
          meetingDateIst: mDateIst,
          startTimeIst: mStartIst,
          endTimeIst: mEndIst,
          meetingLink: mLink,
          instructorName: mInstructor,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Unable to schedule meeting.");
      setMTitle("");
      setMTopic("");
      setMLink("");
      setNotice("Live training session scheduled in IST for selected batch.");
      await fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scheduling failed.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteMeeting = async (id: string) => {
    if (busyKey) return;
    setBusyKey(`del-m-${id}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/training/meetings/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to remove meeting.");
      setNotice("Training session removed.");
      await fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Batch Filter + Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0e1118] p-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              {
                key: "assignments",
                label: "Assignments",
                count: assignments.length,
                icon: BookOpen,
              },
              {
                key: "submissions",
                label: "Submissions & Grading",
                count: submissions.length,
                icon: FolderGit2,
              },
              {
                key: "doubts",
                label: "Mentor Doubts",
                count: doubts.filter((d) => d.status === "PENDING").length,
                icon: MessageSquare,
              },
              {
                key: "meetings",
                label: "Live Meetings (IST)",
                count: meetings.length,
                icon: Video,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-amber-400 text-slate-950"
                    : "border border-white/10 bg-[#090a0f] text-slate-300 hover:bg-white/[0.06]"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active ? "bg-slate-950/20 text-slate-950" : "bg-white/10 text-slate-300"
                  }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="batch-scope" className="text-xs font-medium text-slate-400">
            Batch Scope:
          </label>
          <select
            id="batch-scope"
            value={selectedCycleId}
            onChange={(e) => setSelectedCycleId(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs font-medium text-white focus:border-amber-300 focus:outline-none"
          >
            <option value="">All Batches</option>
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} (Cycle #{c.cycle_number})
              </option>
            ))}
          </select>
        </div>
      </div>

      {notice ? (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-3 text-xs text-emerald-200">
          {notice}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-rose-500/35 bg-rose-950/25 p-3 text-xs text-rose-200">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#0e1118] p-12 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading batch training data...</span>
        </div>
      ) : null}

      {/* TAB 1: ASSIGNMENTS */}
      {!loading && activeTab === "assignments" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateAssignment}
            className="space-y-4 rounded-2xl border border-white/10 bg-[#0e1118] p-5 lg:col-span-5"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Plus className="h-4 w-4 text-amber-300" />
              <span>Publish Batch Assignment</span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Target Batch / Cycle *
              </label>
              <select
                required
                value={aCycleId}
                onChange={(e) => setACycleId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white focus:border-amber-300 focus:outline-none"
              >
                <option value="ALL">All Batches (Global)</option>
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Cycle #{c.cycle_number})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Module *
              </label>
              <select
                value={aModule}
                onChange={(e) => setAModule(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white focus:border-amber-300 focus:outline-none"
              >
                {TRAINING_MODULES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Assignment Title *
              </label>
              <input
                type="text"
                required
                value={aTitle}
                onChange={(e) => setATitle(e.target.value)}
                placeholder="e.g. Build Logistic Regression Pipeline from Scratch"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Instructions & Deliverables *
              </label>
              <textarea
                rows={4}
                required
                value={aDescription}
                onChange={(e) => setADescription(e.target.value)}
                placeholder="Include dataset requirements, notebook structure, README checklist..."
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Deadline (IST)
                </label>
                <input
                  type="datetime-local"
                  value={aDeadline}
                  onChange={(e) => setADeadline(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-xs text-white focus:border-amber-300 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Max Marks
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={aMaxMarks}
                  onChange={(e) => setAMaxMarks(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white focus:border-amber-300 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busyKey === "create-assignment"}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              {busyKey === "create-assignment" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>Publish Assignment</span>
            </button>
          </form>

          <div className="space-y-3 lg:col-span-7">
            {assignments.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-10 text-center text-sm text-slate-400">
                No assignments published for this filter yet.
              </div>
            ) : (
              assignments.map((a) => (
                <div
                  key={a.id}
                  className="rounded-2xl border border-white/10 bg-[#0e1118] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                          {a.cycle_name}
                        </span>
                        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-slate-300">
                          {a.module_name}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Max: {a.max_marks} marks
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-bold text-white">{a.title}</h3>
                    </div>

                    <button
                      type="button"
                      disabled={busyKey === `del-a-${a.id}`}
                      onClick={() => handleDeleteAssignment(a.id)}
                      className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-2 text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                      title="Delete assignment"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-300">
                    {a.description}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[11px] text-slate-400">
                    <span>
                      Deadline:{" "}
                      {a.deadline
                        ? new Date(a.deadline).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                          }) + " IST"
                        : "No deadline"}
                    </span>
                    <span>
                      Submissions: <strong className="text-white">{a.total_submissions}</strong> ·
                      Pending review:{" "}
                      <strong className="text-amber-300">{a.pending_review_count}</strong> ·
                      Graded: <strong className="text-emerald-300">{a.graded_count}</strong>
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {/* TAB 2: SUBMISSIONS & GRADING */}
      {!loading && activeTab === "submissions" ? (
        <div className="space-y-4">
          {submissions.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-10 text-center text-sm text-slate-400">
              No student GitHub submissions received yet.
            </div>
          ) : (
            submissions.map((s) => {
              const draft = gradeDrafts[s.id] ?? {
                marks: "",
                feedback: "",
                status: s.status,
              };
              return (
                <div
                  key={s.id}
                  className="rounded-2xl border border-white/10 bg-[#0e1118] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">
                          {s.student_name}
                        </span>
                        <span className="text-xs text-slate-400">({s.student_email})</span>
                        <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                          {s.cycle_name}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-medium text-amber-200">
                        {s.assignment_title}{" "}
                        <span className="text-xs text-slate-400">
                          ({s.module_name} · Max {s.max_marks})
                        </span>
                      </p>
                    </div>

                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        s.status === "GRADED"
                          ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
                          : s.status === "NEEDS_REVISION"
                            ? "border-rose-400/35 bg-rose-400/15 text-rose-300"
                            : "border-amber-400/35 bg-amber-400/15 text-amber-300"
                      }`}
                    >
                      {s.status.replace("_", " ")}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#090a0f] px-3.5 py-2.5 text-xs">
                    <a
                      href={s.github_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-mono text-cyan-300 hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{s.github_url}</span>
                    </a>
                    <span className="text-slate-400">Branch: {s.branch_name}</span>
                    {s.note ? (
                      <span className="text-slate-300">Note: {s.note}</span>
                    ) : null}
                  </div>

                  <div className="grid gap-3 md:grid-cols-12">
                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-400">
                        Review Status
                      </label>
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          setGradeDrafts((prev) => ({
                            ...prev,
                            [s.id]: {
                              ...draft,
                              status: e.target.value as AdminSubmission["status"],
                            },
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white"
                      >
                        <option value="GRADED">GRADED</option>
                        <option value="NEEDS_REVISION">NEEDS_REVISION</option>
                        <option value="PENDING_REVIEW">PENDING_REVIEW</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-400">
                        Marks (0–{s.max_marks})
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={s.max_marks}
                        value={draft.marks}
                        onChange={(e) =>
                          setGradeDrafts((prev) => ({
                            ...prev,
                            [s.id]: { ...draft, marks: e.target.value },
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white"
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
                            [s.id]: { ...draft, feedback: e.target.value },
                          }))
                        }
                        placeholder="Constructive code review & suggestions..."
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white placeholder-slate-500"
                      />
                    </div>
                    <div className="flex items-end md:col-span-2">
                      <button
                        type="button"
                        disabled={busyKey === `grade-${s.id}`}
                        onClick={() => handleSaveGrade(s)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{busyKey === `grade-${s.id}` ? "Saving..." : "Save Grade"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : null}

      {/* TAB 3: DOUBTS DESK */}
      {!loading && activeTab === "doubts" ? (
        <div className="space-y-4">
          {doubts.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-10 text-center text-sm text-slate-400">
              No student doubts submitted yet.
            </div>
          ) : (
            doubts.map((d) => (
              <div
                key={d.id}
                className="rounded-2xl border border-white/10 bg-[#0e1118] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">{d.student_name}</span>
                      <span className="text-xs text-slate-400">({d.student_email})</span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300">
                        {d.module_name || d.assignment_title || "General"}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-white">{d.title}</h3>
                  </div>

                  <div className="flex items-center gap-2">
                    {d.has_screenshot && d.screenshot_api_url ? (
                      <button
                        type="button"
                        onClick={() => setPreviewImageUrl(d.screenshot_api_url)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#090a0f] px-2.5 py-1 text-xs font-medium text-amber-300 hover:border-amber-300/40"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>View Screenshot</span>
                      </button>
                    ) : null}
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        d.status === "RESOLVED"
                          ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
                          : "border-amber-400/35 bg-amber-400/15 text-amber-300"
                      }`}
                    >
                      {d.status}
                    </span>
                  </div>
                </div>

                <p className="whitespace-pre-line rounded-xl border border-white/10 bg-[#090a0f] p-3.5 text-xs leading-relaxed text-slate-300">
                  {d.description}
                </p>

                {d.replies.length > 0 ? (
                  <div className="space-y-2 pl-3 border-l-2 border-cyan-400/30">
                    {d.replies.map((r) => (
                      <div key={r.id} className="rounded-xl bg-white/[0.03] p-3 text-xs">
                        <p className="font-semibold text-cyan-300">
                          {r.author_name} ·{" "}
                          <span className="text-[10px] font-normal text-slate-500">
                            {new Date(r.created_at).toLocaleString("en-IN")}
                          </span>
                        </p>
                        <p className="mt-1 text-slate-200">{r.message}</p>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={replyDrafts[d.id] || ""}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [d.id]: e.target.value }))
                    }
                    placeholder="Write mentor explanation or fix..."
                    className="flex-1 rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busyKey === `doubt-${d.id}` || !(replyDrafts[d.id] || "").trim()}
                    onClick={() => handleDoubtReply(d.id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-400/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/25 disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send Reply</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `doubt-${d.id}`}
                    onClick={() =>
                      handleDoubtReply(
                        d.id,
                        d.status === "RESOLVED" ? "PENDING" : "RESOLVED"
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-40"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {d.status === "RESOLVED" ? "Reopen" : "Mark Resolved"}
                    </span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {/* TAB 4: LIVE TRAINING MEETINGS (IST) */}
      {!loading && activeTab === "meetings" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateMeeting}
            className="space-y-4 rounded-2xl border border-white/10 bg-[#0e1118] p-5 lg:col-span-5"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <CalendarClock className="h-4 w-4 text-amber-300" />
              <span>Schedule Live Training Session (IST)</span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Target Batch / Cycle *
              </label>
              <select
                required
                value={mCycleId}
                onChange={(e) => setMCycleId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white"
              >
                <option value="ALL">All Batches (Global)</option>
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Cycle #{c.cycle_number})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Session Title *
              </label>
              <input
                type="text"
                required
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder="e.g. Week 2 Live Mentorship: Feature Engineering"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white placeholder-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Topic / Agenda *
              </label>
              <input
                type="text"
                required
                value={mTopic}
                onChange={(e) => setMTopic(e.target.value)}
                placeholder="e.g. Handling missing values, encoding, leakage prevention"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white placeholder-slate-500"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Date (IST) *
                </label>
                <input
                  type="date"
                  required
                  value={mDateIst}
                  onChange={(e) => setMDateIst(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-2.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Start (IST) *
                </label>
                <input
                  type="time"
                  required
                  value={mStartIst}
                  onChange={(e) => setMStartIst(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-2.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  End (IST) *
                </label>
                <input
                  type="time"
                  required
                  value={mEndIst}
                  onChange={(e) => setMEndIst(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-2.5 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Meeting Link (Google Meet / Zoom) *
              </label>
              <input
                type="url"
                required
                value={mLink}
                onChange={(e) => setMLink(e.target.value)}
                placeholder="https://meet.google.com/xxx-xxxx-xxx"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white placeholder-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Instructor Name
              </label>
              <input
                type="text"
                value={mInstructor}
                onChange={(e) => setMInstructor(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              disabled={busyKey === "create-meeting"}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              {busyKey === "create-meeting" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>Schedule Session</span>
            </button>
          </form>

          <div className="space-y-3 lg:col-span-7">
            {meetings.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-10 text-center text-sm text-slate-400">
                No training sessions scheduled yet.
              </div>
            ) : (
              meetings.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl border border-white/10 bg-[#0e1118] p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                          {m.cycle_name}
                        </span>
                        <span className="text-xs font-medium text-amber-300">
                          {m.date_label_ist} ({m.day_name_ist}) · {m.start_time_ist} –{" "}
                          {m.end_time_ist} IST
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-bold text-white">{m.title}</h3>
                      <p className="mt-1 text-xs text-slate-300">Topic: {m.topic}</p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Instructor: {m.instructor_name}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === `del-m-${m.id}`}
                      onClick={() => handleDeleteMeeting(m.id)}
                      className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-2 text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <a
                      href={m.meeting_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{m.meeting_link}</span>
                    </a>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {previewImageUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] p-4">
            <button
              type="button"
              onClick={() => setPreviewImageUrl(null)}
              className="absolute right-3 top-3 rounded-lg border border-white/15 bg-black/60 p-2 text-white hover:bg-white/10"
              aria-label="Close image preview"
            >
              <X className="h-4 w-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewImageUrl}
              alt="Doubt attachment"
              className="max-h-[80vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
