"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FolderGit2,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  ListChecks,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  UploadCloud,
  User,
  Video,
  X,
  XCircle,
} from "lucide-react";
import {
  PROGRAM_CONFIG,
  SAMPLE_CURRICULUM_MODULES,
} from "@/config/program";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { formatPaymentChannelLabel } from "@/lib/payment-status";
import { TRAINING_MODULES, validateGitHubUrl } from "@/lib/student-portal";
import {
  MISSING_SCREENSHOT_ERROR,
  validateScreenshotMeta,
  validateUpiUtr,
} from "@/lib/validation";

export interface PortalStudentProfile {
  id: string;
  student_name: string;
  college_name: string;
  branch: string;
  internship_course: string;
  mobile: string;
  email: string;
  linkedin_url: string | null;
  github_url: string | null;
  technical_skills: string[];
  resume_filename: string | null;
  registration_status: "Pending" | "Confirmed" | "Failed";
  cycle_id: string | null;
  cycle: {
    id: string;
    cycle_number: number;
    name: string;
  } | null;
  created_at: string;
}

export interface PortalPaymentRecord {
  id: string;
  payment_channel: "MANUAL_QR" | "CASHFREE";
  cashfree_order_id: string | null;
  cashfree_payment_id: string | null;
  upi_utr: string | null;
  amount: number;
  currency: string;
  status: string;
  verification_status: "PENDING" | "APPROVED" | "REJECTED";
  is_test_payment: boolean;
  payment_method: string | null;
  failure_reason: string | null;
  reject_reason: string | null;
  has_screenshot: boolean;
  verified_by: string | null;
  created_at: string;
  completed_at: string | null;
  uploaded_at: string;
  verified_at: string | null;
  approved_at: string | null;
  rejected_at: string | null;
}

interface DashboardPayload {
  student: PortalStudentProfile;
  latestPayment: PortalPaymentRecord | null;
  summary: {
    totalAssignments: number;
    completedAssignments: number;
    pendingAssignments: number;
    progressPercentage: number;
    upcomingDeadlinesCount: number;
    resolvedDoubtsCount: number;
    pendingDoubtsCount: number;
    averagePercentage: number | null;
  };
  assignments: Array<{
    id: string;
    title: string;
    description: string;
    module_name: string;
    published_at: string;
    deadline: string | null;
    max_marks: number;
    submission: {
      id: string;
      github_url: string;
      branch_name: string;
      note: string | null;
      status: "PENDING_REVIEW" | "GRADED" | "NEEDS_REVISION";
      marks: number | null;
      feedback: string | null;
      graded_by: string | null;
      submitted_at: string;
      updated_at: string;
      graded_at: string | null;
    } | null;
  }>;
  doubts: Array<{
    id: string;
    title: string;
    module_name: string | null;
    assignment_id: string | null;
    assignment_title: string | null;
    description: string;
    has_screenshot: boolean;
    screenshot_api_url: string | null;
    status: "PENDING" | "RESOLVED";
    resolved_at: string | null;
    created_at: string;
    updated_at: string;
    replies: Array<{
      id: string;
      author_role: string;
      author_name: string;
      message: string;
      created_at: string;
    }>;
  }>;
  meetings: Array<{
    id: string;
    title: string;
    topic: string;
    meeting_date_ist: string;
    date_label_ist: string;
    day_name_ist: string;
    start_time_ist: string;
    end_time_ist: string;
    starts_at: string;
    ends_at: string;
    meeting_link: string;
    instructor_name: string;
    is_upcoming: boolean;
  }>;
  nextMeeting: DashboardPayload["meetings"][number] | null;
  recentActivity: Array<{
    id: string;
    type: "VERIFIED" | "SUBMISSION" | "GRADED" | "DOUBT" | "REPLY";
    title: string;
    subtitle: string;
    timestamp: string;
  }>;
}

type NavTab =
  | "overview"
  | "tasks"
  | "assignments"
  | "github"
  | "doubts"
  | "profile";

interface TaskTimelineItem {
  id: string;
  phase: "START" | "ASSIGNMENT" | "MEETING" | "MODULE" | "END";
  stageLabel: string;
  title: string;
  subtitle: string;
  status: "COMPLETED" | "SUBMITTED" | "REVISION" | "PENDING";
  statusLabel: string;
  metaText?: string | null;
  actionLabel?: string;
  assignmentId?: string;
  meetingLink?: string;
}

export function StudentDashboardClient({
  initialPortalStatus,
  initialStudent,
  initialLatestPayment,
}: {
  initialPortalStatus: "PENDING" | "APPROVED" | "REJECTED";
  initialStudent: PortalStudentProfile;
  initialLatestPayment: PortalPaymentRecord | null;
}) {
  const router = useRouter();

  const [portalStatus, setPortalStatus] = useState<
    "PENDING" | "APPROVED" | "REJECTED"
  >(initialPortalStatus);
  const [student, setStudent] = useState<PortalStudentProfile>(initialStudent);
  const [latestPayment, setLatestPayment] = useState<PortalPaymentRecord | null>(
    initialLatestPayment
  );
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [loadingDash, setLoadingDash] = useState(
    initialPortalStatus === "APPROVED"
  );
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Navigation & layout state
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [tasksFilter, setTasksFilter] = useState<"ALL" | "PENDING" | "COMPLETED">("ALL");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Rejected proof resubmission state
  const [resubmitFile, setResubmitFile] = useState<File | null>(null);
  const [resubmitPreview, setResubmitPreview] = useState<string | null>(null);
  const [resubmitUtr, setResubmitUtr] = useState("");
  const [resubmitError, setResubmitError] = useState<string | null>(null);
  const [resubmitSuccess, setResubmitSuccess] = useState<string | null>(null);
  const [resubmitting, setResubmitting] = useState(false);
  const resubmitInputRef = useRef<HTMLInputElement>(null);

  // GitHub submission form state
  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [githubUrlInput, setGithubUrlInput] = useState("");
  const [branchInput, setBranchInput] = useState("main");
  const [noteInput, setNoteInput] = useState("");
  const [submittingRepo, setSubmittingRepo] = useState(false);
  const [repoMessage, setRepoMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Doubt desk form state
  const [doubtTitle, setDoubtTitle] = useState("");
  const [doubtModule, setDoubtModule] = useState<string>(TRAINING_MODULES[0]);
  const [doubtAssignmentId, setDoubtAssignmentId] = useState("");
  const [doubtDescription, setDoubtDescription] = useState("");
  const [doubtFile, setDoubtFile] = useState<File | null>(null);
  const [doubtPreview, setDoubtPreview] = useState<string | null>(null);
  const [submittingDoubt, setSubmittingDoubt] = useState(false);
  const [doubtMessage, setDoubtMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const doubtFileRef = useRef<HTMLInputElement>(null);

  const kickRevokedSession = useCallback(() => {
    window.location.replace("/student/login?revoked=1");
  }, []);

  const loadApprovedDashboard = useCallback(async (silent = false) => {
    if (!silent) {
      setLoadingDash(true);
    }
    try {
      const res = await fetch("/api/student/dashboard", { cache: "no-store" });
      if (res.status === 401) {
        kickRevokedSession();
        return;
      }
      if (res.status === 403) {
        const body = await res.json().catch(() => ({}));
        if (body.portalStatus) setPortalStatus(body.portalStatus);
        return;
      }
      if (!res.ok) return;
      const payload = (await res.json()) as DashboardPayload;
      setDashboard(payload);
      setStudent(payload.student);
      setLatestPayment(payload.latestPayment);
      setSelectedAssignmentId((prev) => {
        if (prev && payload.assignments.some((a) => a.id === prev)) return prev;
        return payload.assignments[0]?.id ?? "";
      });
    } finally {
      if (!silent) {
        setLoadingDash(false);
      }
    }
  }, [kickRevokedSession]);

  const checkVerificationStatus = useCallback(
    async (manual = false) => {
      if (manual) setRefreshingStatus(true);
      try {
        const res = await fetch("/api/student/me", { cache: "no-store" });
        if (res.status === 401) {
          kickRevokedSession();
          return;
        }
        if (!res.ok) return;
        const body = await res.json();
        setStudent(body.student);
        setLatestPayment(body.latestPayment);
        setPortalStatus(body.portalStatus);
        if (body.portalStatus === "APPROVED") {
          await loadApprovedDashboard(!manual);
        }
      } finally {
        if (manual) setRefreshingStatus(false);
      }
    },
    [kickRevokedSession, loadApprovedDashboard]
  );

  // Initial load for APPROVED portal
  useEffect(() => {
    if (portalStatus === "APPROVED" && !dashboard) {
      void loadApprovedDashboard(false);
    }
  }, [portalStatus, dashboard, loadApprovedDashboard]);

  // Automatic background refresh & revocation detection across ALL states (PENDING, REJECTED, APPROVED)
  const handleStudentAutoSync = useCallback(() => {
    if (portalStatus === "APPROVED") {
      return loadApprovedDashboard(true);
    }
    return checkVerificationStatus(false);
  }, [portalStatus, loadApprovedDashboard, checkVerificationStatus]);

  useAutoRefresh(handleStudentAutoSync, 4000, true);

  useEffect(() => {
    return () => {
      if (resubmitPreview) URL.revokeObjectURL(resubmitPreview);
      if (doubtPreview) URL.revokeObjectURL(doubtPreview);
    };
  }, [resubmitPreview, doubtPreview]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/student/logout", { method: "POST" });
      router.replace("/student/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const handleCopyMeetingLink = async (id: string, link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLinkId(id);
      window.setTimeout(() => setCopiedLinkId(null), 2000);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const handleResubmitFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setResubmitError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    const err = validateScreenshotMeta(file);
    if (err) {
      setResubmitError(err);
      setResubmitFile(null);
      if (resubmitPreview) URL.revokeObjectURL(resubmitPreview);
      setResubmitPreview(null);
      return;
    }
    if (resubmitPreview) URL.revokeObjectURL(resubmitPreview);
    setResubmitFile(file);
    setResubmitPreview(URL.createObjectURL(file));
  };

  const handleResubmitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resubmitting) return;
    setResubmitError(null);
    setResubmitSuccess(null);

    if (!resubmitFile) {
      setResubmitError(MISSING_SCREENSHOT_ERROR);
      return;
    }
    const utrErr = validateUpiUtr(resubmitUtr);
    if (utrErr) {
      setResubmitError(utrErr);
      return;
    }

    setResubmitting(true);
    try {
      const fd = new FormData();
      fd.append("payment_screenshot", resubmitFile);
      fd.append("upi_utr", resubmitUtr.trim());

      const res = await fetch("/api/student/resubmit-payment", {
        method: "POST",
        body: fd,
      });
      if (res.status === 401) {
        kickRevokedSession();
        return;
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResubmitError(body.error || "Unable to resubmit payment proof.");
        return;
      }

      setResubmitSuccess(body.message || "Payment proof resubmitted successfully.");
      setResubmitFile(null);
      setResubmitUtr("");
      if (resubmitPreview) URL.revokeObjectURL(resubmitPreview);
      setResubmitPreview(null);
      if (resubmitInputRef.current) resubmitInputRef.current.value = "";
      setLatestPayment(body.payment);
      setPortalStatus("PENDING");
    } catch {
      setResubmitError("Network error while uploading proof.");
    } finally {
      setResubmitting(false);
    }
  };

  const handleSubmitGithub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRepo) return;
    setRepoMessage(null);

    const urlErr = validateGitHubUrl(githubUrlInput);
    if (urlErr) {
      setRepoMessage({ type: "err", text: urlErr });
      return;
    }

    setSubmittingRepo(true);
    try {
      const res = await fetch("/api/student/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignmentId: selectedAssignmentId,
          githubUrl: githubUrlInput.trim(),
          branchName: branchInput.trim() || "main",
          note: noteInput.trim(),
        }),
      });
      if (res.status === 401) {
        kickRevokedSession();
        return;
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRepoMessage({
          type: "err",
          text: body.error || "Unable to submit repository.",
        });
        return;
      }
      setRepoMessage({
        type: "ok",
        text: "GitHub repository submitted successfully for mentor review.",
      });
      setGithubUrlInput("");
      setNoteInput("");
      await loadApprovedDashboard();
    } catch {
      setRepoMessage({
        type: "err",
        text: "Network error while submitting GitHub repository.",
      });
    } finally {
      setSubmittingRepo(false);
    }
  };

  const handleDoubtFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDoubtMessage(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    const err = validateScreenshotMeta(file);
    if (err) {
      setDoubtMessage({ type: "err", text: err });
      setDoubtFile(null);
      if (doubtPreview) URL.revokeObjectURL(doubtPreview);
      setDoubtPreview(null);
      return;
    }
    if (doubtPreview) URL.revokeObjectURL(doubtPreview);
    setDoubtFile(file);
    setDoubtPreview(URL.createObjectURL(file));
  };

  const handleSubmitDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingDoubt) return;
    setDoubtMessage(null);
    setSubmittingDoubt(true);

    try {
      const fd = new FormData();
      fd.append("title", doubtTitle.trim());
      fd.append("moduleName", doubtModule);
      if (doubtAssignmentId) fd.append("assignmentId", doubtAssignmentId);
      fd.append("description", doubtDescription.trim());
      if (doubtFile) fd.append("screenshot", doubtFile);

      const res = await fetch("/api/student/doubts", {
        method: "POST",
        body: fd,
      });
      if (res.status === 401) {
        kickRevokedSession();
        return;
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDoubtMessage({
          type: "err",
          text: body.error || "Unable to submit doubt.",
        });
        return;
      }

      setDoubtMessage({
        type: "ok",
        text: "Doubt submitted! Our mentor team will reply shortly.",
      });
      setDoubtTitle("");
      setDoubtDescription("");
      setDoubtAssignmentId("");
      setDoubtFile(null);
      if (doubtPreview) URL.revokeObjectURL(doubtPreview);
      setDoubtPreview(null);
      if (doubtFileRef.current) doubtFileRef.current.value = "";
      await loadApprovedDashboard();
    } catch {
      setDoubtMessage({
        type: "err",
        text: "Network error while submitting doubt.",
      });
    } finally {
      setSubmittingDoubt(false);
    }
  };

  // =========================================================================
  // STATE 1: PAYMENT VERIFICATION PENDING (Locked Training Access)
  // =========================================================================
  if (portalStatus === "PENDING") {
    return (
      <div className="min-h-screen bg-[#090a0f] neural-fallback-bg px-4 py-8 text-slate-100 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-6">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <Link href="/" className="flex items-center gap-2.5">
              <Image
                src="/images/perfionix-logo.svg"
                alt="Perfionix AI"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
              <span className="font-bold text-white">
                Perfionix <span className="text-cyan-400">AI</span>
              </span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{loggingOut ? "Signing out..." : "Logout"}</span>
            </button>
          </header>

          <section className="rounded-3xl border border-amber-400/35 bg-[#11131a]/90 backdrop-blur-xl/95 p-6 shadow-2xl sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-400/15 text-amber-300">
                  <Clock className="h-6 w-6" />
                </div>
                <div>
                  <span className="inline-flex items-center rounded-full border border-amber-400/35 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    Pending Admin Approval
                  </span>
                  <h1
                    className="mt-2 text-2xl font-bold text-white sm:text-3xl"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    Payment Verification Pending
                  </h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                    Welcome, <strong className="text-white">{student.student_name}</strong>.
                    Your payment details have been received and are currently under
                    review by the Perfionix AI team. Your full training dashboard will
                    unlock automatically once approved.
                  </p>
                </div>
              </div>
            </div>

            {resubmitSuccess ? (
              <div className="mt-4 rounded-xl border border-emerald-400/35 bg-emerald-950/30 p-3 text-xs text-emerald-200">
                {resubmitSuccess}
              </div>
            ) : null}

            <div className="mt-6 grid gap-3 rounded-2xl border border-white/10 bg-[#090a0f]/85 p-5 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs text-slate-400">Student Name</p>
                <p className="mt-0.5 font-semibold text-white">{student.student_name}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Registration ID</p>
                <p className="mt-0.5 font-mono text-xs text-cyan-200">{student.id}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Registered Email</p>
                <p className="mt-0.5 text-slate-200">{student.email}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Enrolled Course</p>
                <p className="mt-0.5 font-semibold text-white">
                  {student.internship_course || "AI/ML"}
                  {student.cycle ? ` · ${student.cycle.name}` : ""}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Registration Date</p>
                <p className="mt-0.5 text-slate-200">
                  {new Date(student.created_at).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}{" "}
                  IST
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Payment Method</p>
                <p className="mt-0.5 text-slate-200">
                  {latestPayment
                    ? formatPaymentChannelLabel(latestPayment.payment_channel)
                    : "Pending Submission"}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Payment Amount</p>
                <p className="mt-0.5 font-semibold text-amber-300">
                  ₹{Number(latestPayment?.amount ?? PROGRAM_CONFIG.feeInr).toLocaleString("en-IN")} INR
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Payment Verification Status</p>
                <p className="mt-0.5 font-semibold text-amber-300">
                  Pending Verification
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void checkVerificationStatus(true)}
                disabled={refreshingStatus}
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:brightness-105 disabled:opacity-55"
              >
                <RefreshCw
                  className={`h-4 w-4 ${refreshingStatus ? "animate-spin" : ""}`}
                />
                <span>{refreshingStatus ? "Checking..." : "Refresh Status"}</span>
              </button>
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-5 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.08]"
              >
                <HelpCircle className="h-4 w-4" />
                <span>Contact Support</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center gap-2 rounded-full border border-rose-500/35 bg-rose-950/30 px-5 py-2.5 text-sm font-medium text-rose-200 hover:bg-rose-500/20"
              >
                <LogOut className="h-4 w-4" />
                <span>Logout</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STATE 2: PAYMENT VERIFICATION REJECTED (Reason + Resubmit Proof)
  // =========================================================================
  if (portalStatus === "REJECTED") {
    const rejectionReason =
      latestPayment?.reject_reason ||
      latestPayment?.failure_reason ||
      "Payment proof could not be verified. Please upload a valid UPI payment screenshot and UTR.";

    return (
      <div className="min-h-screen bg-[#090a0f] neural-fallback-bg px-4 py-8 text-slate-100 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-6">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <Link href="/" className="flex items-center gap-2.5">
              <Image
                src="/images/perfionix-logo.svg"
                alt="Perfionix AI"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
              <span className="font-bold text-white">
                Perfionix <span className="text-cyan-400">AI</span>
              </span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{loggingOut ? "Signing out..." : "Logout"}</span>
            </button>
          </header>

          <section className="rounded-3xl border border-rose-500/35 bg-[#11131a]/90 backdrop-blur-xl/95 p-6 shadow-2xl sm:p-8">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/15 text-rose-400">
                <XCircle className="h-6 w-6" />
              </div>
              <div>
                <span className="inline-flex items-center rounded-full border border-rose-500/35 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                  Rejected
                </span>
                <h1
                  className="mt-2 text-2xl font-bold text-white sm:text-3xl"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Payment Verification Rejected
                </h1>
                <p className="mt-1.5 text-sm text-slate-300">
                  Your recent payment submission requires attention before your training
                  access can be activated.
                </p>
              </div>
            </div>

            <div className="mt-6 grid gap-3 rounded-2xl border border-white/10 bg-[#090a0f]/85 p-5 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs text-slate-400">Student Name</p>
                <p className="mt-0.5 font-semibold text-white">{student.student_name}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Registration ID</p>
                <p className="mt-0.5 font-mono text-xs text-cyan-200">{student.id}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Payment Status</p>
                <p className="mt-0.5 font-semibold text-rose-400">Rejected</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Rejection Date</p>
                <p className="mt-0.5 text-slate-200">
                  {latestPayment?.rejected_at
                    ? new Date(latestPayment.rejected_at).toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      }) + " IST"
                    : new Date(latestPayment?.created_at ?? Date.now()).toLocaleDateString("en-IN")}
                </p>
              </div>
              <div className="sm:col-span-2 rounded-xl border border-rose-500/35 bg-rose-950/25 p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-rose-300">
                  Rejection Reason
                </p>
                <p className="mt-1 text-sm text-rose-100">{rejectionReason}</p>
              </div>
            </div>

            {/* Resubmit Payment Proof Form */}
            <form
              onSubmit={handleResubmitSubmit}
              className="mt-6 grid gap-6 rounded-2xl border border-white/10 bg-[#090a0f]/85 p-5 lg:grid-cols-12"
            >
              <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-4 text-center lg:col-span-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Scan &amp; Pay ₹{PROGRAM_CONFIG.feeInr}
                </p>
                <div className="mt-3 overflow-hidden rounded-xl border border-white/15 bg-black p-2">
                  <Image
                    src={PROGRAM_CONFIG.paymentQrUrl}
                    alt="Perfionix AI PhonePe QR Code"
                    width={190}
                    height={190}
                    className="h-44 w-44 object-contain"
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  Upload a fresh, clear screenshot of your completed ₹{PROGRAM_CONFIG.feeInr} payment.
                </p>
              </div>

              <div className="space-y-4 lg:col-span-7">
                <h2 className="text-base font-bold text-white">
                  Resubmit Payment Proof
                </h2>

                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    Updated Payment Screenshot (JPG, PNG, WEBP · Max 5 MB) *
                  </label>
                  <input
                    ref={resubmitInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleResubmitFile}
                    className="sr-only"
                    id="resubmit-screenshot"
                  />
                  {!resubmitFile ? (
                    <label
                      htmlFor="resubmit-screenshot"
                      className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 bg-[#11131a]/90 backdrop-blur-xl p-5 text-center transition hover:border-amber-300/60"
                    >
                      <UploadCloud className="h-7 w-7 text-amber-300" />
                      <span className="mt-2 text-xs font-medium text-slate-200">
                        Click to choose payment screenshot
                      </span>
                    </label>
                  ) : (
                    <div className="mt-1.5 flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#11131a]/90 backdrop-blur-xl p-3">
                      <div className="flex items-center gap-3">
                        {resubmitPreview ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={resubmitPreview}
                            alt="Selected screenshot"
                            className="h-12 w-12 rounded-lg object-cover"
                          />
                        ) : null}
                        <div>
                          <p className="text-xs font-medium text-white">
                            {resubmitFile.name}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {(resubmitFile.size / (1024 * 1024)).toFixed(2)} MB
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setResubmitFile(null);
                          if (resubmitPreview) URL.revokeObjectURL(resubmitPreview);
                          setResubmitPreview(null);
                          if (resubmitInputRef.current) resubmitInputRef.current.value = "";
                        }}
                        className="rounded-lg border border-rose-500/35 p-1.5 text-rose-300 hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="resubmit-utr"
                    className="block text-xs font-medium text-slate-300"
                  >
                    UPI Transaction ID / UTR Number *
                  </label>
                  <input
                    id="resubmit-utr"
                    type="text"
                    required
                    value={resubmitUtr}
                    onChange={(e) => {
                      setResubmitUtr(e.target.value);
                      setResubmitError(null);
                    }}
                    onBlur={async () => {
                      const trimmed = resubmitUtr.trim();
                      if (!trimmed || validateUpiUtr(trimmed)) return;
                      try {
                        const res = await fetch("/api/register/check-unique", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ upi_utr: trimmed }),
                        });
                        if (!res.ok) return;
                        const data = await res.json();
                        if (data?.duplicates?.upi_utr) {
                          setResubmitError(data.duplicates.upi_utr);
                        }
                      } catch {
                        // Backend still enforces uniqueness on submit
                      }
                    }}
                    placeholder="e.g. 412345678901"
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                  />
                </div>

                {resubmitError ? (
                  <p className="rounded-xl border border-rose-500/35 bg-rose-950/30 p-2.5 text-xs text-rose-200">
                    {resubmitError}
                  </p>
                ) : null}

                <div className="flex flex-wrap gap-3">
                  <button
                    type="submit"
                    disabled={resubmitting}
                    className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-6 py-2.5 text-sm font-semibold text-slate-950 hover:brightness-105 disabled:opacity-55"
                  >
                    {resubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Submitting Proof...</span>
                      </>
                    ) : (
                      <span>Resubmit Payment Proof</span>
                    )}
                  </button>
                  <Link
                    href="/contact"
                    className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-5 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.08]"
                  >
                    <span>Contact Support</span>
                  </Link>
                </div>
              </div>
            </form>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STATE 3: APPROVED STUDENT DASHBOARD (Full Workspace)
  // =========================================================================
  const navItems: Array<{ key: NavTab; label: string; icon: typeof LayoutDashboard }> = [
    { key: "overview", label: "Overview", icon: LayoutDashboard },
    { key: "tasks", label: "Tasks", icon: ListChecks },
    { key: "assignments", label: "Assignments", icon: BookOpen },
    { key: "github", label: "GitHub Submit", icon: FolderGit2 },
    { key: "doubts", label: "Doubt Desk", icon: MessageSquare },
    { key: "profile", label: "My Profile", icon: User },
  ];

  // Build chronological Start -> Middle -> End task roadmap from real student & batch data
  const timelineTasks: TaskTimelineItem[] = (() => {
    if (!dashboard) return [];

    const items: TaskTimelineItem[] = [
      {
        id: "start-registration",
        phase: "START",
        stageLabel: "Start · Onboarding",
        title: "Student Registration & Resume Uploaded",
        subtitle: `Enrolled in ${student.internship_course || "AI/ML"} (${student.branch}) · Resume: ${student.resume_filename || "Verified"}`,
        status: "COMPLETED",
        statusLabel: "Completed",
        metaText: `Registered on ${new Date(student.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}`,
      },
      {
        id: "start-payment",
        phase: "START",
        stageLabel: "Start · Verification",
        title: "Payment Verification Approved",
        subtitle: `${latestPayment ? formatPaymentChannelLabel(latestPayment.payment_channel) : "Verified Payment"} · ₹${Number(latestPayment?.amount ?? PROGRAM_CONFIG.feeInr).toLocaleString("en-IN")} INR`,
        status: "COMPLETED",
        statusLabel: "Completed",
        metaText: latestPayment?.approved_at
          ? `Approved ${new Date(latestPayment.approved_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })} IST`
          : "Approved by Perfionix Admin",
      },
    ];

    const chronologicalAssignments = [...dashboard.assignments].sort(
      (a, b) => new Date(a.published_at).getTime() - new Date(b.published_at).getTime()
    );

    if (chronologicalAssignments.length > 0) {
      for (const a of chronologicalAssignments) {
        const sub = a.submission;
        const status: TaskTimelineItem["status"] =
          sub?.status === "GRADED"
            ? "COMPLETED"
            : sub?.status === "NEEDS_REVISION"
              ? "REVISION"
              : sub
                ? "SUBMITTED"
                : "PENDING";

        const statusLabel =
          status === "COMPLETED"
            ? `Completed (${sub?.marks ?? 0}/${a.max_marks})`
            : status === "REVISION"
              ? "Needs Revision"
              : status === "SUBMITTED"
                ? "Submitted · In Review"
                : "Pending Submission";

        items.push({
          id: `assign-${a.id}`,
          phase: "ASSIGNMENT",
          stageLabel: `Task · ${a.module_name}`,
          title: a.title,
          subtitle: a.description,
          status,
          statusLabel,
          metaText: a.deadline
            ? `Deadline: ${new Date(a.deadline).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`
            : `Published: ${new Date(a.published_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}`,
          actionLabel:
            status === "COMPLETED"
              ? undefined
              : sub
                ? "Update GitHub Repo"
                : "Submit Task",
          assignmentId: a.id,
        });
      }
    } else {
      // Show official 7-stage curriculum roadmap cleanly when batch assignments have not started yet
      for (const mod of SAMPLE_CURRICULUM_MODULES) {
        items.push({
          id: `module-${mod.number}`,
          phase: "MODULE",
          stageLabel: `Module ${mod.number}`,
          title: mod.title,
          subtitle: mod.summary,
          status: "PENDING",
          statusLabel: "Curriculum Stage",
          metaText: mod.topics.join(" · "),
        });
      }
    }

    for (const m of dashboard.meetings) {
      items.push({
        id: `meeting-${m.id}`,
        phase: "MEETING",
        stageLabel: "Live Session (IST)",
        title: m.title,
        subtitle: `Topic: ${m.topic} · Instructor: ${m.instructor_name}`,
        status: m.is_upcoming ? "PENDING" : "COMPLETED",
        statusLabel: m.is_upcoming ? "Upcoming Session" : "Session Completed",
        metaText: `${m.date_label_ist} (${m.day_name_ist}) · ${m.start_time_ist} – ${m.end_time_ist} IST`,
        actionLabel: m.is_upcoming ? "Join Session" : undefined,
        meetingLink: m.meeting_link,
      });
    }

    const allAssignmentsCompleted =
      dashboard.summary.totalAssignments > 0 &&
      dashboard.summary.completedAssignments === dashboard.summary.totalAssignments &&
      chronologicalAssignments.every((a) => a.submission?.status === "GRADED");

    items.push({
      id: "end-capstone",
      phase: "END",
      stageLabel: "End · Program Completion",
      title: "AI/ML Capstone & Final Evaluation",
      subtitle: allAssignmentsCompleted
        ? "All published batch assignments have been submitted and graded."
        : "Complete and get graded on all published batch assignments from start to finish to wrap up the training track.",
      status: allAssignmentsCompleted
        ? "COMPLETED"
        : dashboard.summary.completedAssignments > 0
          ? "SUBMITTED"
          : "PENDING",
      statusLabel: allAssignmentsCompleted
        ? "Completed"
        : `${dashboard.summary.completedAssignments}/${dashboard.summary.totalAssignments} Assignments Submitted`,
      metaText: "Final Training Milestone",
    });

    return items;
  })();

  const completedTimelineCount = timelineTasks.filter(
    (t) => t.status === "COMPLETED"
  ).length;
  const timelineProgressPct =
    timelineTasks.length > 0
      ? Math.round((completedTimelineCount / timelineTasks.length) * 100)
      : 0;
  const filteredTimelineTasks = timelineTasks.filter((t) => {
    if (tasksFilter === "COMPLETED") return t.status === "COMPLETED";
    if (tasksFilter === "PENDING") return t.status !== "COMPLETED";
    return true;
  });

  return (
    <div className="neural-fallback-bg min-h-screen bg-[#090a0f] text-slate-100">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-white/10 bg-[#0d0f16]/95 p-5 lg:flex">
          <div className="space-y-6">
            <Link href="/" className="flex items-center gap-2.5">
              <Image
                src="/images/perfionix-logo.svg"
                alt="Perfionix AI"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
              <div>
                <p className="text-sm font-bold text-white">
                  Perfionix <span className="text-cyan-400">AI</span>
                </p>
                <p className="font-mono text-[10px] text-slate-400">
                  Student Workspace
                </p>
              </div>
            </Link>

            <div className="rounded-2xl border border-white/10 bg-[#090a0f]/80 p-3.5">
              <p className="truncate text-sm font-semibold text-white">
                {student.student_name}
              </p>
              <p className="truncate text-xs text-slate-400">{student.email}</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <span className="rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  Approved
                </span>
                <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                  {student.cycle?.name || "AI/ML Cohort"}
                </span>
              </div>
            </div>

            <nav aria-label="Student Dashboard Navigation" className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveTab(item.key)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                      active
                        ? "bg-gradient-to-r from-amber-400/20 to-cyan-400/10 text-white ring-1 ring-amber-400/35"
                        : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-100"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${active ? "text-amber-300" : ""}`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200"
          >
            <LogOut className="h-4 w-4" />
            <span>{loggingOut ? "Signing out..." : "Logout"}</span>
          </button>
        </aside>

        {/* Main Content */}
        <div className="flex-1 min-w-0">
          {/* Top Bar */}
          <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0d0f16]/95/95 px-4 py-3.5 backdrop-blur-md sm:px-6">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((p) => !p)}
                  className="rounded-lg border border-white/15 bg-white/[0.04] p-2 text-slate-200 lg:hidden"
                  aria-label="Toggle student menu"
                >
                  {mobileMenuOpen ? (
                    <X className="h-4 w-4" />
                  ) : (
                    <Menu className="h-4 w-4" />
                  )}
                </button>
                <div>
                  <h1 className="text-base font-bold text-white sm:text-lg">
                    {navItems.find((i) => i.key === activeTab)?.label}
                  </h1>
                  <p className="text-[11px] text-slate-400">
                    Perfionix AI · {student.internship_course || "AI/ML"} Training Program
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadApprovedDashboard()}
                  disabled={loadingDash}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingDash ? "animate-spin" : ""}`}
                  />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 lg:hidden"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {mobileMenuOpen ? (
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/10 pt-3 lg:hidden">
                {navItems.map((item) => {
                  const active = activeTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.key);
                        setMobileMenuOpen(false);
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        active
                          ? "bg-amber-400 text-slate-950"
                          : "border border-white/10 bg-[#090a0f] text-slate-300"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </header>

          <main className="mx-auto max-w-6xl p-4 sm:p-6 space-y-6">
            {loadingDash && !dashboard ? (
              <div className="flex items-center justify-center gap-2 rounded-3xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-16 text-sm text-slate-300">
                <Loader2 className="h-5 w-5 animate-spin text-amber-300" />
                <span>Loading your training workspace...</span>
              </div>
            ) : null}

            {/* =========================================================== */}
            {/* TAB: OVERVIEW                                               */}
            {/* =========================================================== */}
            {dashboard && activeTab === "overview" ? (
              <div className="space-y-6">
                {/* Welcome Banner */}
                <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#131622] via-[#11131a] to-[#0c0e14] p-6 shadow-xl">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
                        {student.cycle?.name || "Perfionix AI Cohort"} ·{" "}
                        {student.internship_course || "AI/ML"}
                      </p>
                      <h2
                        className="mt-1.5 text-2xl font-bold text-white sm:text-3xl"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        Welcome back, {student.student_name}
                      </h2>
                      <p className="mt-1 text-sm text-slate-300">
                        {student.college_name} · {student.branch} · Registration ID:{" "}
                        <span className="font-mono text-xs text-cyan-300">
                          {student.id}
                        </span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Payment Verified · Approved</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-400/15 px-3 py-1 text-xs font-semibold text-cyan-200">
                        <GraduationCap className="h-3.5 w-3.5" />
                        <span>Enrollment: Confirmed</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* KPI Stats */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-5">
                    <p className="text-xs font-medium text-slate-400">
                      Overall Progress
                    </p>
                    <p className="mt-2 text-3xl font-bold text-white">
                      {dashboard.summary.progressPercentage}%
                    </p>
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-900">
                      <div
                        style={{ width: `${dashboard.summary.progressPercentage}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-amber-300"
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-5">
                    <p className="text-xs font-medium text-slate-400">
                      Assignments Completed
                    </p>
                    <p className="mt-2 text-3xl font-bold text-emerald-300">
                      {dashboard.summary.completedAssignments}
                      <span className="text-lg font-normal text-slate-500">
                        /{dashboard.summary.totalAssignments}
                      </span>
                    </p>
                    <p className="mt-2 text-xs text-slate-400">
                      {dashboard.summary.pendingAssignments} pending submission
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-5">
                    <p className="text-xs font-medium text-slate-400">
                      Upcoming Deadlines
                    </p>
                    <p className="mt-2 text-3xl font-bold text-amber-300">
                      {dashboard.summary.upcomingDeadlinesCount}
                    </p>
                    <p className="mt-2 text-xs text-slate-400">
                      {dashboard.summary.averagePercentage !== null
                        ? `Avg evaluated score: ${dashboard.summary.averagePercentage}%`
                        : "Awaiting first graded score"}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-5">
                    <p className="text-xs font-medium text-slate-400">Doubt Desk</p>
                    <p className="mt-2 text-3xl font-bold text-cyan-300">
                      {dashboard.summary.resolvedDoubtsCount}
                    </p>
                    <p className="mt-2 text-xs text-slate-400">
                      Resolved ({dashboard.summary.pendingDoubtsCount} pending reply)
                    </p>
                  </div>
                </div>

                {/* Upcoming Live Training Session (IST) + Recent Activity */}
                <div className="grid gap-6 lg:grid-cols-12">
                  <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-6 lg:col-span-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Video className="h-5 w-5 text-cyan-300" />
                        <h3 className="text-base font-bold text-white">
                          Upcoming Live Training Session (IST)
                        </h3>
                      </div>
                      <span className="rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-200">
                        IST
                      </span>
                    </div>

                    {dashboard.nextMeeting ? (
                      <div className="rounded-2xl border border-cyan-400/25 bg-[#090a0f]/85 p-4 space-y-3">
                        <div>
                          <p className="text-xs font-semibold text-amber-300">
                            {dashboard.nextMeeting.date_label_ist} (
                            {dashboard.nextMeeting.day_name_ist}) ·{" "}
                            {dashboard.nextMeeting.start_time_ist} –{" "}
                            {dashboard.nextMeeting.end_time_ist} IST
                          </p>
                          <h4 className="mt-1 text-base font-bold text-white">
                            {dashboard.nextMeeting.title}
                          </h4>
                          <p className="mt-1 text-xs text-slate-300">
                            Topic: {dashboard.nextMeeting.topic}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-400">
                            Instructor: {dashboard.nextMeeting.instructor_name}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2 pt-1">
                          <a
                            href={dashboard.nextMeeting.meeting_link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:brightness-105"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Join Live Session</span>
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyMeetingLink(
                                dashboard.nextMeeting!.id,
                                dashboard.nextMeeting!.meeting_link
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.08]"
                          >
                            {copiedLinkId === dashboard.nextMeeting.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                                <span>Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy Link</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-white/10 bg-[#090a0f]/85 p-6 text-center text-xs text-slate-400">
                        No upcoming live training sessions scheduled yet for your batch.
                      </div>
                    )}

                    {dashboard.meetings.length > 1 ? (
                      <div className="space-y-2 pt-1">
                        <p className="text-xs font-semibold text-slate-400">
                          Batch Schedule ({dashboard.meetings.length} sessions)
                        </p>
                        {dashboard.meetings.slice(0, 3).map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090a0f]/85 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-slate-200">
                                {m.title}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {m.date_label_ist} · {m.start_time_ist} –{" "}
                                {m.end_time_ist} IST
                              </p>
                            </div>
                            <a
                              href={m.meeting_link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 text-cyan-300 hover:underline"
                            >
                              Link
                            </a>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  {/* Recent Activity */}
                  <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-6 lg:col-span-6 space-y-4">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="h-5 w-5 text-amber-300" />
                      <h3 className="text-base font-bold text-white">
                        Recent Activity
                      </h3>
                    </div>

                    {dashboard.recentActivity.length === 0 ? (
                      <div className="rounded-2xl border border-white/10 bg-[#090a0f]/85 p-6 text-center text-xs text-slate-400">
                        Your recent assignment submissions, evaluations, and mentor
                        replies will appear here.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {dashboard.recentActivity.map((act) => (
                          <div
                            key={act.id}
                            className="rounded-xl border border-white/10 bg-[#090a0f]/85 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-semibold text-white">{act.title}</p>
                              <span className="shrink-0 text-[10px] text-slate-500">
                                {new Date(act.timestamp).toLocaleDateString("en-IN", {
                                  timeZone: "Asia/Kolkata",
                                })}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-slate-400">
                              {act.subtitle}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            {/* =========================================================== */}
            {/* TAB: TASKS (START TO END JOURNEY TIMELINE)                  */}
            {/* =========================================================== */}
            {dashboard && activeTab === "tasks" ? (
              <div className="space-y-6">
                <div className="glass-panel rounded-3xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
                        Start → Finish Roadmap · {student.cycle?.name || "AI/ML Cohort"}
                      </p>
                      <h2
                        className="mt-1 text-xl font-bold text-white sm:text-2xl"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        Training Tasks (Start to End)
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">
                        Track every milestone sequentially from registration and verification through modules, live sessions, and capstone evaluation.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { key: "ALL", label: `All (${timelineTasks.length})` },
                          {
                            key: "PENDING",
                            label: `Remaining (${timelineTasks.length - completedTimelineCount})`,
                          },
                          {
                            key: "COMPLETED",
                            label: `Completed (${completedTimelineCount})`,
                          },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setTasksFilter(f.key)}
                          className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                            tasksFilter === f.key
                              ? "bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 text-slate-950"
                              : "border border-white/10 bg-[#090a0f]/80 text-slate-300 hover:bg-white/[0.06]"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-slate-400">Overall Journey Progress</span>
                      <span className="font-semibold text-amber-300">
                        {completedTimelineCount} of {timelineTasks.length} steps ({timelineProgressPct}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#090a0f] ring-1 ring-white/10">
                      <div
                        style={{ width: `${timelineProgressPct}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-amber-300 via-cyan-400 to-emerald-400 transition-all duration-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Vertical Start-to-End Timeline */}
                <div className="relative space-y-4 pl-6 before:absolute before:bottom-4 before:left-[11px] before:top-4 before:w-0.5 before:bg-gradient-to-b before:from-amber-400/70 before:via-cyan-400/50 before:to-emerald-400/60">
                  {filteredTimelineTasks.map((task, idx) => {
                    const isCompleted = task.status === "COMPLETED";
                    const isSubmitted = task.status === "SUBMITTED";
                    const isRevision = task.status === "REVISION";

                    const nodeClass = isCompleted
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                      : isSubmitted
                        ? "border-cyan-400 bg-cyan-500/20 text-cyan-300"
                        : isRevision
                          ? "border-rose-400 bg-rose-500/20 text-rose-300"
                          : "border-amber-400 bg-amber-500/20 text-amber-300";

                    const badgeClass = isCompleted
                      ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
                      : isSubmitted
                        ? "border-cyan-400/35 bg-cyan-400/15 text-cyan-200"
                        : isRevision
                          ? "border-rose-400/35 bg-rose-400/15 text-rose-300"
                          : "border-amber-400/35 bg-amber-400/15 text-amber-300";

                    return (
                      <div key={task.id} className="relative">
                        <span
                          aria-hidden="true"
                          className={`absolute -left-6 top-5 flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-bold ${nodeClass}`}
                        >
                          {isCompleted ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                        </span>

                        <div className="glass-panel glass-panel-hover rounded-2xl p-5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-full border border-white/10 bg-[#090a0f]/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                                  {task.stageLabel}
                                </span>
                                {task.metaText ? (
                                  <span className="text-[11px] text-slate-400">
                                    {task.metaText}
                                  </span>
                                ) : null}
                              </div>
                              <h3 className="mt-2 text-base font-bold text-white">
                                {task.title}
                              </h3>
                              <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-300">
                                {task.subtitle}
                              </p>
                            </div>

                            <div className="flex shrink-0 flex-col items-end gap-2">
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
                              >
                                {task.statusLabel}
                              </span>

                              {task.assignmentId && task.actionLabel ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const match = dashboard.assignments.find(
                                      (a) => a.id === task.assignmentId
                                    );
                                    setSelectedAssignmentId(task.assignmentId!);
                                    setGithubUrlInput(match?.submission?.github_url || "");
                                    setBranchInput(match?.submission?.branch_name || "main");
                                    setNoteInput(match?.submission?.note || "");
                                    setActiveTab("github");
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:brightness-105"
                                >
                                  <FolderGit2 className="h-3.5 w-3.5" />
                                  <span>{task.actionLabel}</span>
                                </button>
                              ) : null}

                              {task.meetingLink && task.actionLabel ? (
                                <a
                                  href={task.meetingLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-400/15 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/25"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  <span>{task.actionLabel}</span>
                                </a>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* =========================================================== */}
            {/* TAB: ASSIGNMENTS                                            */}
            {/* =========================================================== */}
            {dashboard && activeTab === "assignments" ? (
              <div className="space-y-4">
                {dashboard.assignments.length === 0 ? (
                  <div className="rounded-3xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-12 text-center text-sm text-slate-400">
                    No assignments have been published for your batch yet.
                  </div>
                ) : (
                  dashboard.assignments.map((a) => {
                    const sub = a.submission;
                    return (
                      <div
                        key={a.id}
                        className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                                {a.module_name}
                              </span>
                              <span className="text-xs text-slate-400">
                                Max Marks: {a.max_marks}
                              </span>
                            </div>
                            <h3 className="mt-2 text-lg font-bold text-white">
                              {a.title}
                            </h3>
                          </div>

                          <span
                            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                              sub?.status === "GRADED"
                                ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
                                : sub?.status === "NEEDS_REVISION"
                                  ? "border-rose-400/35 bg-rose-400/15 text-rose-300"
                                  : sub
                                    ? "border-cyan-400/35 bg-cyan-400/15 text-cyan-200"
                                    : "border-amber-400/35 bg-amber-400/15 text-amber-300"
                            }`}
                          >
                            {sub ? sub.status.replace("_", " ") : "Not Submitted"}
                          </span>
                        </div>

                        <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">
                          {a.description}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs text-slate-400">
                          <div className="flex flex-wrap gap-4">
                            <span>
                              Published:{" "}
                              {new Date(a.published_at).toLocaleDateString("en-IN", {
                                timeZone: "Asia/Kolkata",
                              })}
                            </span>
                            <span>
                              Deadline:{" "}
                              {a.deadline
                                ? new Date(a.deadline).toLocaleString("en-IN", {
                                    timeZone: "Asia/Kolkata",
                                  }) + " IST"
                                : "Open"}
                            </span>
                          </div>

                          {sub?.status !== "GRADED" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAssignmentId(a.id);
                                setGithubUrlInput(sub?.github_url || "");
                                setBranchInput(sub?.branch_name || "main");
                                setNoteInput(sub?.note || "");
                                setActiveTab("github");
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
                            >
                              <FolderGit2 className="h-3.5 w-3.5" />
                              <span>
                                {sub ? "Update GitHub Submission" : "Submit via GitHub"}
                              </span>
                            </button>
                          ) : null}
                        </div>

                        {sub ? (
                          <div className="rounded-xl border border-white/10 bg-[#090a0f]/85 p-3.5 text-xs space-y-1.5">
                            <p className="text-slate-300">
                              Submitted Repo:{" "}
                              <a
                                href={sub.github_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-mono text-cyan-300 hover:underline"
                              >
                                {sub.github_url}
                              </a>{" "}
                              <span className="text-slate-500">({sub.branch_name})</span>
                            </p>
                            {sub.marks !== null ? (
                              <p className="font-semibold text-emerald-300">
                                Marks Awarded: {sub.marks} / {a.max_marks}
                              </p>
                            ) : null}
                            {sub.feedback ? (
                              <p className="text-slate-300">
                                Mentor Feedback: {sub.feedback}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
            ) : null}

            {/* =========================================================== */}
            {/* TAB: GITHUB SUBMIT                                          */}
            {/* =========================================================== */}
            {dashboard && activeTab === "github" ? (
              <div className="grid gap-6 lg:grid-cols-12">
                <form
                  onSubmit={handleSubmitGithub}
                  className="space-y-4 rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-6 lg:col-span-5"
                >
                  <div className="flex items-center gap-2">
                    <FolderGit2 className="h-5 w-5 text-amber-300" />
                    <h2 className="text-base font-bold text-white">
                      Submit GitHub Assignment
                    </h2>
                  </div>

                  <div>
                    <label
                      htmlFor="gh-assignment"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Select Assignment *
                    </label>
                    <select
                      id="gh-assignment"
                      required
                      value={selectedAssignmentId}
                      onChange={(e) => setSelectedAssignmentId(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3 py-2.5 text-sm text-white focus:border-amber-300 focus:outline-none"
                    >
                      {dashboard.assignments.length === 0 ? (
                        <option value="">No published assignments yet</option>
                      ) : (
                        dashboard.assignments.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.title} ({a.module_name})
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="gh-url"
                      className="block text-xs font-medium text-slate-300"
                    >
                      GitHub Repository URL *
                    </label>
                    <input
                      id="gh-url"
                      type="url"
                      required
                      value={githubUrlInput}
                      onChange={(e) => setGithubUrlInput(e.target.value)}
                      placeholder="https://github.com/username/project-repo"
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="gh-branch"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Branch Name
                    </label>
                    <input
                      id="gh-branch"
                      type="text"
                      value={branchInput}
                      onChange={(e) => setBranchInput(e.target.value)}
                      placeholder="main"
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="gh-note"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Optional Notes for Reviewer
                    </label>
                    <textarea
                      id="gh-note"
                      rows={3}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Setup instructions, accuracy metrics, or observations..."
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                    />
                  </div>

                  {repoMessage ? (
                    <div
                      className={`rounded-xl border p-3 text-xs ${
                        repoMessage.type === "ok"
                          ? "border-emerald-400/35 bg-emerald-950/30 text-emerald-200"
                          : "border-rose-500/35 bg-rose-950/30 text-rose-200"
                      }`}
                    >
                      {repoMessage.text}
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submittingRepo || dashboard.assignments.length === 0}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:brightness-105 disabled:opacity-50"
                  >
                    {submittingRepo ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <span>Submit Repository</span>
                    )}
                  </button>
                </form>

                <div className="space-y-4 lg:col-span-7">
                  <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-6 space-y-4">
                    <h3 className="text-base font-bold text-white">
                      Submission History
                    </h3>

                    {dashboard.assignments.filter((a) => a.submission).length === 0 ? (
                      <p className="rounded-xl border border-white/10 bg-[#090a0f]/85 p-6 text-center text-xs text-slate-400">
                        You have not submitted any GitHub repositories yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {dashboard.assignments
                          .filter((a) => a.submission !== null)
                          .map((a) => {
                            const s = a.submission!;
                            return (
                              <div
                                key={s.id}
                                className="rounded-xl border border-white/10 bg-[#090a0f]/85 p-4 text-xs space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="font-semibold text-white">{a.title}</p>
                                  <span
                                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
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
                                <a
                                  href={s.github_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-cyan-300 hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  <span>{s.github_url}</span>
                                </a>
                                <p className="text-slate-400">
                                  Branch: {s.branch_name} · Updated{" "}
                                  {new Date(s.updated_at).toLocaleString("en-IN", {
                                    timeZone: "Asia/Kolkata",
                                  })}
                                </p>
                                {s.marks !== null ? (
                                  <p className="font-semibold text-emerald-300">
                                    Score: {s.marks} / {a.max_marks}
                                  </p>
                                ) : null}
                                {s.feedback ? (
                                  <p className="text-slate-300">
                                    Feedback: {s.feedback}
                                  </p>
                                ) : null}
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            {/* =========================================================== */}
            {/* TAB: DOUBT DESK                                             */}
            {/* =========================================================== */}
            {dashboard && activeTab === "doubts" ? (
              <div className="grid gap-6 lg:grid-cols-12">
                <form
                  onSubmit={handleSubmitDoubt}
                  className="space-y-4 rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-6 lg:col-span-5"
                >
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-5 w-5 text-cyan-300" />
                    <h2 className="text-base font-bold text-white">Ask a Mentor</h2>
                  </div>

                  <div>
                    <label
                      htmlFor="doubt-title"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Doubt Title *
                    </label>
                    <input
                      id="doubt-title"
                      type="text"
                      required
                      value={doubtTitle}
                      onChange={(e) => setDoubtTitle(e.target.value)}
                      placeholder="e.g. Gradient exploding during PyTorch training"
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="doubt-module"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Related Module *
                    </label>
                    <select
                      id="doubt-module"
                      value={doubtModule}
                      onChange={(e) => setDoubtModule(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3 py-2.5 text-sm text-white focus:border-amber-300 focus:outline-none"
                    >
                      {TRAINING_MODULES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  {dashboard.assignments.length > 0 ? (
                    <div>
                      <label
                        htmlFor="doubt-assignment"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Related Assignment (Optional)
                      </label>
                      <select
                        id="doubt-assignment"
                        value={doubtAssignmentId}
                        onChange={(e) => setDoubtAssignmentId(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3 py-2.5 text-sm text-white focus:border-amber-300 focus:outline-none"
                      >
                        <option value="">General Question</option>
                        {dashboard.assignments.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  <div>
                    <label
                      htmlFor="doubt-desc"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Description / Error Context *
                    </label>
                    <textarea
                      id="doubt-desc"
                      rows={4}
                      required
                      value={doubtDescription}
                      onChange={(e) => setDoubtDescription(e.target.value)}
                      placeholder="Explain what you tried and paste any traceback or issue..."
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#090a0f]/85 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300">
                      Attach Screenshot (Optional · JPG/PNG/WEBP · Max 5 MB)
                    </label>
                    <input
                      ref={doubtFileRef}
                      id="doubt-screenshot-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleDoubtFileChange}
                      className="sr-only"
                    />
                    {!doubtFile ? (
                      <label
                        htmlFor="doubt-screenshot-input"
                        className="mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-[#090a0f]/85 p-3.5 text-xs text-slate-300 hover:border-cyan-300/60"
                      >
                        <UploadCloud className="h-4 w-4 text-cyan-300" />
                        <span>Upload code or error screenshot</span>
                      </label>
                    ) : (
                      <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#090a0f]/85 p-2.5 text-xs">
                        <div className="flex items-center gap-2">
                          {doubtPreview ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={doubtPreview}
                              alt="Doubt attachment preview"
                              className="h-10 w-10 rounded object-cover"
                            />
                          ) : null}
                          <span className="truncate max-w-[180px] text-slate-200">
                            {doubtFile.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDoubtFile(null);
                            if (doubtPreview) URL.revokeObjectURL(doubtPreview);
                            setDoubtPreview(null);
                            if (doubtFileRef.current) doubtFileRef.current.value = "";
                          }}
                          className="rounded p-1 text-rose-300 hover:bg-rose-500/15"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {doubtMessage ? (
                    <div
                      className={`rounded-xl border p-3 text-xs ${
                        doubtMessage.type === "ok"
                          ? "border-emerald-400/35 bg-emerald-950/30 text-emerald-200"
                          : "border-rose-500/35 bg-rose-950/30 text-rose-200"
                      }`}
                    >
                      {doubtMessage.text}
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submittingDoubt}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:brightness-105 disabled:opacity-55"
                  >
                    {submittingDoubt ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Submitting Doubt...</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        <span>Submit Doubt</span>
                      </>
                    )}
                  </button>
                </form>

                <div className="space-y-4 lg:col-span-7">
                  {dashboard.doubts.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-10 text-center text-sm text-slate-400">
                      No doubts raised yet. Use the form to ask our AI/ML mentors
                      whenever you get stuck.
                    </div>
                  ) : (
                    dashboard.doubts.map((d) => (
                      <div
                        key={d.id}
                        className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] text-slate-300">
                                {d.module_name || d.assignment_title || "AI/ML"}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                {new Date(d.created_at).toLocaleString("en-IN", {
                                  timeZone: "Asia/Kolkata",
                                })}
                              </span>
                            </div>
                            <h3 className="mt-1.5 text-base font-bold text-white">
                              {d.title}
                            </h3>
                          </div>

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

                        <p className="whitespace-pre-line text-xs leading-relaxed text-slate-300">
                          {d.description}
                        </p>

                        {d.has_screenshot && d.screenshot_api_url ? (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(d.screenshot_api_url)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#090a0f]/85 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:border-cyan-400/50"
                          >
                            <span>View Attached Screenshot</span>
                          </button>
                        ) : null}

                        {d.replies.length > 0 ? (
                          <div className="space-y-2 border-t border-white/10 pt-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                              Mentor Replies
                            </p>
                            {d.replies.map((r) => (
                              <div
                                key={r.id}
                                className="rounded-xl border border-cyan-400/20 bg-[#090a0f]/85 p-3 text-xs"
                              >
                                <p className="font-semibold text-cyan-200">
                                  {r.author_name} ·{" "}
                                  <span className="text-[10px] font-normal text-slate-500">
                                    {new Date(r.created_at).toLocaleString("en-IN", {
                                      timeZone: "Asia/Kolkata",
                                    })}
                                  </span>
                                </p>
                                <p className="mt-1 text-slate-200">{r.message}</p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-500">
                            Awaiting mentor response...
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {/* =========================================================== */}
            {/* TAB: MY PROFILE                                             */}
            {/* =========================================================== */}
            {dashboard && activeTab === "profile" ? (
              <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <h2 className="text-lg font-bold text-white">Student Profile</h2>
                    <p className="text-xs text-slate-400">
                      Registered details &amp; payment verification record
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Verified Student</span>
                  </span>
                </div>

                <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <p className="text-xs text-slate-400">Registration ID</p>
                    <p className="mt-0.5 font-mono text-xs text-cyan-200">{student.id}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Full Name</p>
                    <p className="mt-0.5 font-semibold text-white">{student.student_name}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Email Address</p>
                    <p className="mt-0.5 text-slate-200">{student.email}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Mobile Number</p>
                    <p className="mt-0.5 text-slate-200">{student.mobile}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">College / University</p>
                    <p className="mt-0.5 text-slate-200">{student.college_name}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Branch</p>
                    <p className="mt-0.5 text-slate-200">{student.branch}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Internship Course</p>
                    <p className="mt-0.5 font-semibold text-white">
                      {student.internship_course || "AI/ML"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Batch / Cycle</p>
                    <p className="mt-0.5 text-slate-200">
                      {student.cycle?.name || "Perfionix Cohort"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Uploaded Resume</p>
                    <p className="mt-0.5 text-slate-200">
                      {student.resume_filename || "Uploaded"}
                    </p>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <p className="text-xs text-slate-400">Technical Skills</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {student.technical_skills.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-xs text-slate-200"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">LinkedIn Profile</p>
                    <p className="mt-0.5 truncate text-xs text-cyan-300">
                      {student.linkedin_url || "Not provided"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">GitHub Profile</p>
                    <p className="mt-0.5 truncate text-xs text-cyan-300">
                      {student.github_url || "Not provided"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Payment Verified By</p>
                    <p className="mt-0.5 text-xs text-slate-300">
                      {latestPayment?.verified_by === "Cashfree Auto-Verified"
                        ? "Cashfree (Automatically Verified)"
                        : latestPayment?.verified_by || "Perfionix Admin"}
                      {latestPayment?.approved_at
                        ? ` (${new Date(latestPayment.approved_at).toLocaleDateString("en-IN")})`
                        : ""}
                    </p>
                  </div>
                </div>
              </div>
            ) : null}
          </main>
        </div>
      </div>

      {lightboxUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] p-4">
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute right-3 top-3 rounded-lg border border-white/15 bg-black/60 p-2 text-white hover:bg-white/10"
              aria-label="Close screenshot"
            >
              <X className="h-4 w-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxUrl}
              alt="Doubt attachment"
              className="max-h-[80vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
