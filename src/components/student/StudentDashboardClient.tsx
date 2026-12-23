"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Bell,
  BookOpen,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FolderGit2,
  GraduationCap,
  HelpCircle,
  History,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Paperclip,
  Pencil,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  UploadCloud,
  User,
  Video,
  X,
  XCircle,
} from "lucide-react";
import { ProfileImageCropModal } from "@/components/student/ProfileImageCropModal";
import { StudentSubmissionHistorySection } from "@/components/student/StudentSubmissionHistorySection";
import {
  SubmissionDetailsModal,
  type StudentSubmissionRecord,
} from "@/components/student/SubmissionDetailsModal";
import { ChangePasswordCard } from "@/components/student/ChangePasswordCard";
import { CompactPaginationBar } from "@/components/training/CompactPaginationBar";
import {
  getSubmissionStatusLabel,
  isSubmissionLate,
  paginateList,
} from "@/lib/submission-helpers";
import {
  PaginatedAssignmentDropdown,
  buildCompactPagination,
  type AssignmentDropdownOption,
} from "@/components/training/PaginatedAssignmentDropdown";
import {
  PaginatedDoubtHistoryDropdown,
  type DoubtHistoryDropdownItem,
} from "@/components/training/PaginatedDoubtHistoryDropdown";
import {
  DocumentPreviewModal,
  formatFileSize,
  type PreviewableDocument,
} from "@/components/admin/DocumentPreviewModal";
import {
  TaskRoadmapCard,
  type TaskTimelineItem,
} from "@/components/student/TaskRoadmapCard";
import {
  BRANCH_OPTIONS,
  PROGRAM_CONFIG,
  SAMPLE_CURRICULUM_MODULES,
} from "@/config/program";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import {
  formatIsoToIst12HourTime,
  formatIsoToIstDdMmYyyy,
} from "@/lib/ist-time";
import { formatPaymentChannelLabel } from "@/lib/payment-status";
import {
  TRAINING_BROADCAST_CHANNEL,
  TRAINING_MODULES,
  validateGitHubUrl,
} from "@/lib/student-portal";
import {
  ACADEMIC_YEAR_OPTIONS,
  getMaxProfileImageBytes,
  isValidAcademicYear,
  isValidBranch,
  isValidCollegeName,
  isValidEmail,
  isValidIndianMobile,
  isValidPlatformUrl,
  isValidStudentName,
  MISSING_SCREENSHOT_ERROR,
  normalizeEmail,
  normalizeMobile,
  validateProfileImageMeta,
  validateScreenshotMeta,
  validateUpiUtr,
} from "@/lib/validation";

export interface PortalStudentProfile {
  id: string;
  registration_id?: string | null;
  student_name: string;
  college_name: string;
  branch: string;
  academic_year?: string | null;
  internship_course: string;
  mobile: string;
  email: string;
  linkedin_url: string | null;
  github_url: string | null;
  technical_skills: string[];
  resume_filename: string | null;
  profile_image_url?: string | null;
  profile_image_updated_at?: string | null;
  registration_status: "Pending" | "Confirmed" | "Failed";
  cycle_id: string | null;
  cycle: {
    id: string;
    cycle_number: number;
    name: string;
  } | null;
  created_at: string;
}

function getStudentInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function StudentAvatar({
  name,
  imageUrl,
  sizeClass = "h-10 w-10 text-xs",
}: {
  name: string;
  imageUrl?: string | null;
  sizeClass?: string;
}) {
  if (imageUrl) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={imageUrl}
        alt={`${name} profile photo`}
        className={`${sizeClass} shrink-0 rounded-full border border-amber-400/40 object-cover bg-[#090a0f]`}
      />
    );
  }
  return (
    <span
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full border border-amber-400/35 bg-amber-400/15 font-bold text-amber-200`}
    >
      {getStudentInitials(name)}
    </span>
  );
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
  tasksComingSoonMode?: boolean;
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
    attachments: Array<PreviewableDocument & {
      assignment_id: string | null;
      mime_type: string;
      sort_order: number;
      created_at: string;
      updated_at: string;
    }>;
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
  submissions?: StudentSubmissionRecord[];
  modules?: Array<{
    id: string;
    name: string;
    description: string;
    details: string;
    sort_order: number;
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
    resolved_by?: string | null;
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
    module_name?: string;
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
    status?: string;
    is_upcoming: boolean;
  }>;
  nextMeeting: DashboardPayload["meetings"][number] | null;
  notifications?: Array<{
    id: string;
    student_id: string;
    assignment_id: string | null;
    meeting_id?: string | null;
    doubt_id?: string | null;
    type: string;
    title: string;
    message: string;
    is_read: boolean;
    read_at: string | null;
    created_at: string;
  }>;
  unreadNotificationsCount?: number;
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
  | "history"
  | "doubts"
  | "profile";

export function StudentDashboardClient({
  initialPortalStatus,
  initialStudent,
  initialLatestPayment,
  initialTasksComingSoonMode = false,
  initialTab = "overview",
}: {
  initialPortalStatus: "PENDING" | "APPROVED" | "REJECTED";
  initialStudent: PortalStudentProfile;
  initialLatestPayment: PortalPaymentRecord | null;
  initialTasksComingSoonMode?: boolean;
  initialTab?: NavTab;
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

  const tasksComingSoonMode =
    dashboard?.tasksComingSoonMode ?? initialTasksComingSoonMode;

  // Navigation & layout state
  const [activeTab, setActiveTabState] = useState<NavTab>(() => {
    if (
      initialTasksComingSoonMode &&
      (initialTab === "assignments" ||
        initialTab === "github" ||
        initialTab === "history" ||
        initialTab === "doubts")
    ) {
      return "tasks";
    }
    return initialTab;
  });

  const setActiveTab = useCallback(
    (nextTab: NavTab) => {
      const restricted =
        nextTab === "assignments" ||
        nextTab === "github" ||
        nextTab === "history" ||
        nextTab === "doubts";
      const resolvedTab: NavTab =
        tasksComingSoonMode && restricted ? "tasks" : nextTab;
      setActiveTabState(resolvedTab);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        if (url.searchParams.has("tab")) {
          url.searchParams.set("tab", resolvedTab);
          window.history.replaceState({}, "", url.toString());
        }
      }
    },
    [tasksComingSoonMode]
  );

  useEffect(() => {
    if (!tasksComingSoonMode) return;
    if (
      activeTab === "assignments" ||
      activeTab === "github" ||
      activeTab === "history" ||
      activeTab === "doubts"
    ) {
      setActiveTabState("tasks");
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        if (url.searchParams.has("tab")) {
          url.searchParams.set("tab", "tasks");
          window.history.replaceState({}, "", url.toString());
        }
      }
    }
  }, [tasksComingSoonMode, activeTab]);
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
  const [githubHistoryPage, setGithubHistoryPage] = useState(1);
  const [inspectSubmission, setInspectSubmission] =
    useState<StudentSubmissionRecord | null>(null);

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
  const dashSeqRef = useRef(0);
  const [dashError, setDashError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<PreviewableDocument | null>(null);

  // Assignments section selector state
  const [viewAssignmentId, setViewAssignmentId] = useState("");

  // Overview Recent Activity & Doubt Desk history pagination/selection state
  const [recentActivityPage, setRecentActivityPage] = useState(1);
  const [studentDoubtStatusFilter, setStudentDoubtStatusFilter] = useState<
    "ALL" | "PENDING" | "RESOLVED"
  >("ALL");
  const [studentDoubtSortOrder, setStudentDoubtSortOrder] = useState<
    "NEWEST_FIRST" | "OLDEST_FIRST"
  >("NEWEST_FIRST");
  const [selectedStudentDoubtId, setSelectedStudentDoubtId] = useState("");

  // Student Profile Editing & Avatar Upload State
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFieldErrors, setProfileFieldErrors] = useState<
    Record<string, string>
  >({});
  const [profileFeedback, setProfileFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [profileDraft, setProfileDraft] = useState({
    student_name: initialStudent.student_name,
    mobile: initialStudent.mobile,
    email: initialStudent.email,
    college_name: initialStudent.college_name,
    branch: initialStudent.branch,
    academic_year: initialStudent.academic_year ?? "",
    linkedin_url: initialStudent.linkedin_url ?? "",
    github_url: initialStudent.github_url ?? "",
  });

  // Verification challenges when email or mobile is changed
  const [emailVerifyState, setEmailVerifyState] = useState({
    password: "",
    verificationId: "",
    codeInput: "",
    previewCode: "",
    maskedTarget: "",
    verifiedForValue: "",
    sending: false,
    confirming: false,
    error: null as string | null,
  });
  const [mobileVerifyState, setMobileVerifyState] = useState({
    password: "",
    verificationId: "",
    codeInput: "",
    previewCode: "",
    maskedTarget: "",
    verifiedForValue: "",
    sending: false,
    confirming: false,
    error: null as string | null,
  });

  // Circular profile image upload / crop / delete state
  const profileImageInputRef = useRef<HTMLInputElement | null>(null);
  const [cropImageFile, setCropImageFile] = useState<File | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarUploadProgress, setAvatarUploadProgress] = useState(0);
  const [removingAvatar, setRemovingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  // Student in-app notification state
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [markingNotifId, setMarkingNotifId] = useState<string | null>(null);
  const [markingAllNotifs, setMarkingAllNotifs] = useState(false);
  const notificationsRef = useRef<HTMLDivElement | null>(null);

  const kickRevokedSession = useCallback(() => {
    window.location.replace("/student/login?revoked=1");
  }, []);

  const loadApprovedDashboard = useCallback(async (silent = false) => {
    const seq = ++dashSeqRef.current;
    if (!silent) {
      setLoadingDash(true);
      setDashError(null);
    }
    try {
      const res = await fetch("/api/student/dashboard", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      if (res.status === 401) {
        kickRevokedSession();
        return;
      }
      if (res.status === 403) {
        const body = await res.json().catch(() => ({}));
        if (body.portalStatus) setPortalStatus(body.portalStatus);
        return;
      }
      if (!res.ok) {
        if (!silent) {
          setDashError("Unable to load assignments and dashboard data. Please try again.");
        }
        return;
      }
      const payload = (await res.json()) as DashboardPayload;
      if (seq !== dashSeqRef.current) return;
      setDashError(null);
      setDashboard(payload);
      setStudent(payload.student);
      setLatestPayment(payload.latestPayment);
      setSelectedAssignmentId((prev) => {
        if (prev && payload.assignments.some((a) => a.id === prev)) return prev;
        return payload.assignments[0]?.id ?? "";
      });
      setViewAssignmentId((prev) => {
        if (prev && payload.assignments.some((a) => a.id === prev)) return prev;
        return payload.assignments[0]?.id ?? "";
      });
      if (payload.modules && payload.modules.length > 0) {
        setDoubtModule((prev) => {
          if (payload.modules!.some((m) => m.name === prev)) return prev;
          return payload.modules![0].name;
        });
      }
    } catch {
      if (!silent) {
        setDashError("Network error while loading your training dashboard.");
      }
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
        const res = await fetch("/api/student/me", {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        });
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

  useAutoRefresh(
    handleStudentAutoSync,
    3000,
    !isEditingProfile && !cropImageFile && !uploadingAvatar
  );

  useEffect(() => {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
      return;
    }
    const channel = new BroadcastChannel(TRAINING_BROADCAST_CHANNEL);
    channel.onmessage = (event) => {
      if (event.data?.type === "TRAINING_UPDATED") {
        void handleStudentAutoSync();
      }
    };
    return () => {
      channel.close();
    };
  }, [handleStudentAutoSync]);

  useEffect(() => {
    return () => {
      if (resubmitPreview) URL.revokeObjectURL(resubmitPreview);
      if (doubtPreview) URL.revokeObjectURL(doubtPreview);
    };
  }, [resubmitPreview, doubtPreview]);

  useEffect(() => {
    if (!notificationsOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        notificationsRef.current &&
        !notificationsRef.current.contains(e.target as Node)
      ) {
        setNotificationsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [notificationsOpen]);

  const studentAssignments = useMemo(
    () => dashboard?.assignments ?? [],
    [dashboard?.assignments]
  );

  const studentDropdownItems = useMemo<AssignmentDropdownOption[]>(
    () =>
      studentAssignments.map((a) => ({
        id: a.id,
        title: a.title,
        subtitle: `${a.module_name} · ${
          a.submission ? a.submission.status.replace("_", " ") : "Not Submitted"
        }`,
        searchText: `${a.title} ${a.module_name}`,
      })),
    [studentAssignments]
  );

  const notificationsList = useMemo(
    () => dashboard?.notifications ?? [],
    [dashboard?.notifications]
  );

  const unreadNotificationsCount = dashboard?.unreadNotificationsCount ?? 0;

  const activeAssignmentIndex = useMemo(() => {
    if (studentAssignments.length === 0) return -1;
    const idx = studentAssignments.findIndex((a) => a.id === viewAssignmentId);
    return idx >= 0 ? idx : 0;
  }, [studentAssignments, viewAssignmentId]);

  const activeViewAssignment =
    activeAssignmentIndex >= 0
      ? studentAssignments[activeAssignmentIndex]
      : null;

  const totalAssignmentPages = studentAssignments.length;
  const currentAssignmentPage =
    activeAssignmentIndex >= 0 ? activeAssignmentIndex + 1 : 0;

  const paginationItems = useMemo(
    () => buildCompactPagination(totalAssignmentPages, currentAssignmentPage),
    [totalAssignmentPages, currentAssignmentPage]
  );

  // Recent Activity pagination (5 items per page, preserves page on sync)
  const RECENT_ACTIVITY_PAGE_SIZE = 5;
  const allRecentActivities = useMemo(
    () => dashboard?.recentActivity ?? [],
    [dashboard?.recentActivity]
  );
  const totalRecentActivityPages = Math.max(
    1,
    Math.ceil(allRecentActivities.length / RECENT_ACTIVITY_PAGE_SIZE)
  );
  const safeRecentActivityPage = Math.min(
    Math.max(1, recentActivityPage),
    totalRecentActivityPages
  );
  const pagedRecentActivities = useMemo(() => {
    const start = (safeRecentActivityPage - 1) * RECENT_ACTIVITY_PAGE_SIZE;
    return allRecentActivities.slice(start, start + RECENT_ACTIVITY_PAGE_SIZE);
  }, [allRecentActivities, safeRecentActivityPage]);
  const recentActivityPaginationItems = useMemo(
    () => buildCompactPagination(totalRecentActivityPages, safeRecentActivityPage),
    [totalRecentActivityPages, safeRecentActivityPage]
  );

  // Student Doubt Desk history filtering, sorting, and dropdown items
  const filteredStudentDoubts = useMemo(() => {
    const base = (dashboard?.doubts ?? []).filter((d) => {
      if (
        studentDoubtStatusFilter !== "ALL" &&
        d.status !== studentDoubtStatusFilter
      ) {
        return false;
      }
      return true;
    });
    base.sort((a, b) => {
      const diff =
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      if (diff !== 0) {
        return studentDoubtSortOrder === "OLDEST_FIRST" ? diff : -diff;
      }
      return studentDoubtSortOrder === "OLDEST_FIRST"
        ? a.id.localeCompare(b.id)
        : b.id.localeCompare(a.id);
    });
    return base;
  }, [dashboard?.doubts, studentDoubtStatusFilter, studentDoubtSortOrder]);

  const studentDoubtHistoryItems = useMemo<DoubtHistoryDropdownItem[]>(
    () =>
      filteredStudentDoubts.map((d) => ({
        id: d.id,
        title: d.title,
        moduleName: d.module_name || d.assignment_title || "AI/ML",
        submittedDateLabel: `${formatIsoToIstDdMmYyyy(d.created_at)}, ${formatIsoToIst12HourTime(d.created_at)} IST`,
        status: d.status,
        repliesCount: d.replies.length,
        searchText: `${d.title} ${d.description} ${d.module_name || ""} ${d.assignment_title || ""} ${d.status}`,
      })),
    [filteredStudentDoubts]
  );

  const activeStudentDoubt = useMemo(() => {
    if (filteredStudentDoubts.length === 0) return null;
    return (
      filteredStudentDoubts.find((d) => d.id === selectedStudentDoubtId) ??
      filteredStudentDoubts[0]
    );
  }, [filteredStudentDoubts, selectedStudentDoubtId]);

  const handleSelectViewAssignment = (id: string) => {
    setViewAssignmentId(id);
  };

  const handleGoToAssignmentPage = (page: number) => {
    if (page < 1 || page > totalAssignmentPages) return;
    const target = studentAssignments[page - 1];
    if (target) {
      setViewAssignmentId(target.id);
    }
  };

  const handleMarkNotificationRead = async (notificationId: string) => {
    if (markingNotifId) return;
    setMarkingNotifId(notificationId);
    try {
      const res = await fetch("/api/student/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ action: "mark_read", notificationId }),
      });
      if (res.status === 401) {
        kickRevokedSession();
        return;
      }
      if (!res.ok) return;
      const body = await res.json();
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              notifications: body.notifications,
              unreadNotificationsCount: body.unreadCount,
            }
          : prev
      );
    } finally {
      setMarkingNotifId(null);
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    if (markingAllNotifs || unreadNotificationsCount === 0) return;
    setMarkingAllNotifs(true);
    try {
      const res = await fetch("/api/student/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ action: "mark_all_read" }),
      });
      if (res.status === 401) {
        kickRevokedSession();
        return;
      }
      if (!res.ok) return;
      const body = await res.json();
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              notifications: body.notifications,
              unreadNotificationsCount: body.unreadCount,
            }
          : prev
      );
    } finally {
      setMarkingAllNotifs(false);
    }
  };

  const broadcastProfileSync = () => {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
      return;
    }
    try {
      const channel = new BroadcastChannel(TRAINING_BROADCAST_CHANNEL);
      channel.postMessage({ type: "TRAINING_UPDATED", ts: Date.now() });
      channel.close();
    } catch {
      // Ignore broadcast restriction
    }
  };

  const resetProfileEditor = useCallback(
    (source: PortalStudentProfile) => {
      setProfileDraft({
        student_name: source.student_name,
        mobile: source.mobile,
        email: source.email,
        college_name: source.college_name,
        branch: source.branch,
        academic_year: source.academic_year ?? "",
        linkedin_url: source.linkedin_url ?? "",
        github_url: source.github_url ?? "",
      });
      setProfileFieldErrors({});
      setEmailVerifyState({
        password: "",
        verificationId: "",
        codeInput: "",
        previewCode: "",
        maskedTarget: "",
        verifiedForValue: "",
        sending: false,
        confirming: false,
        error: null,
      });
      setMobileVerifyState({
        password: "",
        verificationId: "",
        codeInput: "",
        previewCode: "",
        maskedTarget: "",
        verifiedForValue: "",
        sending: false,
        confirming: false,
        error: null,
      });
    },
    []
  );

  const handleStartEditProfile = () => {
    setProfileFeedback(null);
    resetProfileEditor(student);
    setIsEditingProfile(true);
  };

  const handleCancelEditProfile = () => {
    resetProfileEditor(student);
    setIsEditingProfile(false);
  };

  const handleSendContactVerification = async (
    targetType: "email" | "mobile"
  ) => {
    const isEmail = targetType === "email";
    const state = isEmail ? emailVerifyState : mobileVerifyState;
    const setState = isEmail ? setEmailVerifyState : setMobileVerifyState;
    const targetValue = isEmail ? profileDraft.email : profileDraft.mobile;

    if (!state.password) {
      setState((prev) => ({
        ...prev,
        error: "Enter your current password to request a verification code.",
      }));
      return;
    }

    setState((prev) => ({ ...prev, sending: true, error: null }));
    try {
      const res = await fetch("/api/student/profile/verify-contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_code",
          targetType,
          targetValue,
          currentPassword: state.password,
        }),
      });
      if (res.status === 401) {
        const body = await res.json().catch(() => ({}));
        if (body.sessionRevoked) {
          kickRevokedSession();
          return;
        }
        throw new Error(body.error || "Incorrect current password.");
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Unable to send verification code.");
      }
      setState((prev) => ({
        ...prev,
        sending: false,
        verificationId: body.verificationId,
        previewCode: body.verificationCodePreview || "",
        maskedTarget: body.maskedTarget || targetValue,
        verifiedForValue: "",
        codeInput: "",
        error: null,
      }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        sending: false,
        error: err instanceof Error ? err.message : "Verification request failed.",
      }));
    }
  };

  const handleConfirmContactVerification = async (
    targetType: "email" | "mobile"
  ) => {
    const isEmail = targetType === "email";
    const state = isEmail ? emailVerifyState : mobileVerifyState;
    const setState = isEmail ? setEmailVerifyState : setMobileVerifyState;
    const normalizedTarget = isEmail
      ? normalizeEmail(profileDraft.email)
      : normalizeMobile(profileDraft.mobile);

    setState((prev) => ({ ...prev, confirming: true, error: null }));
    try {
      const res = await fetch("/api/student/profile/verify-contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm_code",
          verificationId: state.verificationId,
          code: state.codeInput,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Verification code check failed.");
      }
      setState((prev) => ({
        ...prev,
        confirming: false,
        verifiedForValue: normalizedTarget,
        error: null,
      }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        confirming: false,
        error: err instanceof Error ? err.message : "Code confirmation failed.",
      }));
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileSaving) return;

    const errs: Record<string, string> = {};
    const nameTrimmed = profileDraft.student_name.trim();
    const collegeTrimmed = profileDraft.college_name.trim();
    const branchTrimmed = profileDraft.branch.trim();
    const yearTrimmed = profileDraft.academic_year.trim();
    const nextEmail = normalizeEmail(profileDraft.email);
    const nextMobile = normalizeMobile(profileDraft.mobile);
    const nextLinkedin = profileDraft.linkedin_url.trim();
    const nextGithub = profileDraft.github_url.trim();

    if (!isValidStudentName(nameTrimmed)) {
      errs.student_name =
        "Enter a valid full name (letters and spaces only, minimum 3 characters).";
    }
    if (!isValidCollegeName(collegeTrimmed)) {
      errs.college_name = "Enter your college name (minimum 3 characters).";
    }
    if (!isValidBranch(branchTrimmed)) {
      errs.branch = "Select a branch or enter your branch name.";
    }
    if (yearTrimmed && !isValidAcademicYear(yearTrimmed)) {
      errs.academic_year = "Academic year must be 2 to 40 characters.";
    }
    if (!isValidIndianMobile(nextMobile)) {
      errs.mobile =
        "Enter a valid 10-digit Indian mobile number (starting with 6-9).";
    }
    if (!isValidEmail(nextEmail)) {
      errs.email = "Enter a valid email address.";
    }
    if (nextLinkedin && !isValidPlatformUrl(nextLinkedin, "linkedin.com")) {
      errs.linkedin_url = "Enter a valid linkedin.com profile URL.";
    }
    if (nextGithub && !isValidPlatformUrl(nextGithub, "github.com")) {
      errs.github_url = "Enter a valid github.com profile URL.";
    }

    const emailChanged = nextEmail !== student.email;
    const mobileChanged = nextMobile !== student.mobile;

    if (
      emailChanged &&
      emailVerifyState.verifiedForValue !== nextEmail
    ) {
      errs.email =
        "Please verify your new email address above before saving changes.";
    }
    if (
      mobileChanged &&
      mobileVerifyState.verifiedForValue !== nextMobile
    ) {
      errs.mobile =
        "Please verify your new mobile number above before saving changes.";
    }

    if (Object.keys(errs).length > 0) {
      setProfileFieldErrors(errs);
      setProfileFeedback({
        type: "err",
        text: Object.values(errs)[0],
      });
      return;
    }

    setProfileSaving(true);
    setProfileFieldErrors({});
    setProfileFeedback(null);

    try {
      const res = await fetch("/api/student/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_name: nameTrimmed,
          college_name: collegeTrimmed,
          branch: branchTrimmed,
          academic_year: yearTrimmed,
          mobile: nextMobile,
          email: nextEmail,
          linkedin_url: nextLinkedin,
          github_url: nextGithub,
          ...(emailChanged
            ? { emailVerificationId: emailVerifyState.verificationId }
            : {}),
          ...(mobileChanged
            ? { mobileVerificationId: mobileVerifyState.verificationId }
            : {}),
        }),
      });
      if (res.status === 401) {
        kickRevokedSession();
        return;
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (body.fieldErrors) {
          setProfileFieldErrors(body.fieldErrors);
        }
        throw new Error(body.error || "Unable to update your profile.");
      }

      if (body.student) {
        setStudent(body.student);
        setDashboard((prev) =>
          prev ? { ...prev, student: body.student } : prev
        );
      }
      setIsEditingProfile(false);
      setProfileFeedback({
        type: "ok",
        text: "Profile updated successfully across your student and admin records.",
      });
      broadcastProfileSync();
      await loadApprovedDashboard(true);
    } catch (err) {
      setProfileFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Unable to save profile changes.",
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSelectProfileImageFile = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = "";
    setAvatarError(null);
    setProfileFeedback(null);
    if (!file) return;

    const metaError = validateProfileImageMeta(
      { size: file.size, type: file.type, name: file.name },
      getMaxProfileImageBytes()
    );
    if (metaError) {
      setAvatarError(metaError);
      setProfileFeedback({ type: "err", text: metaError });
      return;
    }

    setCropImageFile(file);
  };

  const handleUploadCroppedProfileImage = async (croppedFile: File) => {
    const sizeErr = validateProfileImageMeta(
      {
        size: croppedFile.size,
        type: croppedFile.type,
        name: croppedFile.name,
      },
      getMaxProfileImageBytes()
    );
    if (sizeErr) {
      setAvatarError(sizeErr);
      return;
    }

    setUploadingAvatar(true);
    setAvatarUploadProgress(15);
    setAvatarError(null);

    try {
      const fd = new FormData();
      fd.append("image", croppedFile);

      const result = await new Promise<{ student?: PortalStudentProfile }>(
        (resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", "/api/student/profile/image");
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && ev.total > 0) {
              const pct = Math.min(92, Math.round((ev.loaded / ev.total) * 90));
              setAvatarUploadProgress(pct);
            }
          };
          xhr.onload = () => {
            setAvatarUploadProgress(100);
            let parsed: { error?: string; student?: PortalStudentProfile } = {};
            try {
              parsed = JSON.parse(xhr.responseText || "{}");
            } catch {
              parsed = {};
            }
            if (xhr.status === 401) {
              kickRevokedSession();
              reject(new Error("Session expired."));
              return;
            }
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(parsed);
            } else {
              reject(
                new Error(parsed.error || "Unable to upload profile photo.")
              );
            }
          };
          xhr.onerror = () =>
            reject(new Error("Network error while uploading profile photo."));
          xhr.send(fd);
        }
      );

      if (result.student) {
        setStudent(result.student);
        setDashboard((prev) =>
          prev ? { ...prev, student: result.student! } : prev
        );
      }
      setCropImageFile(null);
      setProfileFeedback({
        type: "ok",
        text: "Profile photo updated and synchronized across your dashboard.",
      });
      broadcastProfileSync();
      await loadApprovedDashboard(true);
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Failed to upload profile photo."
      );
    } finally {
      setUploadingAvatar(false);
      setAvatarUploadProgress(0);
    }
  };

  const handleRemoveProfileImage = async () => {
    if (removingAvatar || uploadingAvatar || !student.profile_image_url) return;
    setRemovingAvatar(true);
    setAvatarError(null);
    setProfileFeedback(null);
    try {
      const res = await fetch("/api/student/profile/image", {
        method: "DELETE",
      });
      if (res.status === 401) {
        kickRevokedSession();
        return;
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Unable to remove profile photo.");
      }
      if (body.student) {
        setStudent(body.student);
        setDashboard((prev) =>
          prev ? { ...prev, student: body.student } : prev
        );
      }
      setProfileFeedback({
        type: "ok",
        text: "Profile photo removed.",
      });
      broadcastProfileSync();
      await loadApprovedDashboard(true);
    } catch (err) {
      setProfileFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Unable to remove profile photo.",
      });
    } finally {
      setRemovingAvatar(false);
    }
  };

  const handleNotificationClick = (notif: {
    id: string;
    type?: string;
    assignment_id: string | null;
    meeting_id?: string | null;
    doubt_id?: string | null;
    is_read: boolean;
  }) => {
    if (!notif.is_read) {
      void handleMarkNotificationRead(notif.id);
    }
    if (
      notif.type === "ASSIGNMENT_EVALUATED" ||
      notif.type === "ASSIGNMENT_SUBMISSION_SUCCESS"
    ) {
      setActiveTab("history");
      setNotificationsOpen(false);
    } else if (notif.assignment_id) {
      const targetExists = studentAssignments.some(
        (a) => a.id === notif.assignment_id
      );
      setActiveTab("assignments");
      if (targetExists) {
        setViewAssignmentId(notif.assignment_id);
      }
      setNotificationsOpen(false);
    } else if (notif.doubt_id) {
      setActiveTab("doubts");
      setStudentDoubtStatusFilter("ALL");
      setSelectedStudentDoubtId(notif.doubt_id);
      setNotificationsOpen(false);
    } else if (notif.meeting_id) {
      setActiveTab("overview");
      setNotificationsOpen(false);
    }
  };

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
      setGithubHistoryPage(1);
      await loadApprovedDashboard();
      broadcastProfileSync();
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
                <p className="mt-0.5 font-mono text-xs text-cyan-200">
                  {student.registration_id || "Assigned upon payment approval"}
                </p>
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
                <p className="mt-0.5 font-mono text-xs text-cyan-200">
                  {student.registration_id || "Assigned upon payment approval"}
                </p>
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
  const allNavItems: Array<{ key: NavTab; label: string; icon: typeof LayoutDashboard }> = [
    { key: "overview", label: "Overview", icon: LayoutDashboard },
    { key: "tasks", label: "Tasks", icon: ListChecks },
    { key: "assignments", label: "Assignments", icon: BookOpen },
    { key: "github", label: "GitHub Submit", icon: FolderGit2 },
    { key: "history", label: "Submission History", icon: History },
    { key: "doubts", label: "Doubt Desk", icon: MessageSquare },
    { key: "profile", label: "My Profile", icon: User },
  ];

  const navItems = tasksComingSoonMode
    ? allNavItems.filter(
        (item) =>
          item.key !== "assignments" &&
          item.key !== "github" &&
          item.key !== "history" &&
          item.key !== "doubts"
      )
    : allNavItems;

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
          attachments: a.attachments,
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
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between gap-4 self-start overflow-y-auto border-r border-white/10 bg-[#0d0f16]/95 p-5 lg:flex">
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
              <div className="flex items-center gap-3">
                <StudentAvatar
                  name={student.student_name}
                  imageUrl={student.profile_image_url}
                  sizeClass="h-10 w-10 text-xs"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">
                    {student.student_name}
                  </p>
                  <p className="truncate text-[11px] font-mono text-cyan-300">
                    {student.registration_id || "Pending ID"}
                  </p>
                </div>
              </div>
              <p className="mt-2 truncate text-xs text-slate-400">{student.email}</p>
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
            className="flex w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200"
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
                    Perfionix AI · {student.internship_course || "AI/ML"} Internship and Mentorship Program
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab("profile")}
                  title="View My Profile"
                  className="hidden items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1 transition hover:border-amber-300/40 sm:inline-flex"
                >
                  <StudentAvatar
                    name={student.student_name}
                    imageUrl={student.profile_image_url}
                    sizeClass="h-7 w-7 text-[10px]"
                  />
                  <span className="font-mono text-[11px] font-semibold text-cyan-200">
                    {student.registration_id || "Pending"}
                  </span>
                </button>
                {/* Notification Bell & Dropdown */}
                <div ref={notificationsRef} className="relative">
                  <button
                    type="button"
                    aria-expanded={notificationsOpen}
                    aria-label="Notifications"
                    onClick={() => setNotificationsOpen((p) => !p)}
                    className="relative inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] p-2 text-slate-200 transition hover:border-amber-300/50 hover:bg-white/[0.08]"
                  >
                    <Bell className="h-4 w-4 text-amber-300" />
                    {unreadNotificationsCount > 0 ? (
                      <span className="absolute -right-1.5 -top-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-amber-400 px-1 py-0.5 text-[10px] font-bold leading-none text-slate-950 shadow">
                        {unreadNotificationsCount > 99
                          ? "99+"
                          : unreadNotificationsCount}
                      </span>
                    ) : null}
                  </button>

                  {notificationsOpen ? (
                    <div className="absolute right-0 top-full z-50 mt-2 w-[calc(100vw-2rem)] max-w-sm overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] shadow-2xl sm:w-96">
                      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-white">
                            Notifications
                          </span>
                          {unreadNotificationsCount > 0 ? (
                            <span className="rounded-full border border-amber-400/35 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                              {unreadNotificationsCount} unread
                            </span>
                          ) : null}
                        </div>

                        <button
                          type="button"
                          disabled={
                            unreadNotificationsCount === 0 || markingAllNotifs
                          }
                          onClick={() => void handleMarkAllNotificationsRead()}
                          className="text-[11px] font-semibold text-amber-300 hover:underline disabled:opacity-40 disabled:no-underline"
                        >
                          {markingAllNotifs ? "Updating..." : "Mark All as Read"}
                        </button>
                      </div>

                      <div className="perfionix-scrollbar max-h-96 divide-y divide-white/10 overflow-y-auto overflow-x-hidden">
                        {notificationsList.length === 0 ? (
                          <p className="px-4 py-8 text-center text-xs text-slate-400">
                            No notifications yet. Assignment, meeting, doubt, and
                            submission updates will appear here.
                          </p>
                        ) : (
                          notificationsList.map((n) => (
                            <div
                              key={n.id}
                              onClick={() => handleNotificationClick(n)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  handleNotificationClick(n);
                                }
                              }}
                              className={`cursor-pointer px-4 py-3 transition hover:bg-white/[0.04] ${
                                n.is_read ? "opacity-75" : "bg-amber-400/[0.05]"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex min-w-0 items-start gap-2">
                                  {!n.is_read ? (
                                    <span
                                      aria-label="Unread"
                                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-400"
                                    />
                                  ) : (
                                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-slate-700" />
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-white">
                                      {n.title}
                                    </p>
                                    <p className="mt-0.5 break-words text-[11px] leading-relaxed text-slate-300">
                                      {n.message}
                                    </p>
                                    <p className="mt-1 text-[10px] text-slate-500">
                                      {formatIsoToIstDdMmYyyy(n.created_at)} ·{" "}
                                      {formatIsoToIst12HourTime(n.created_at)} IST
                                    </p>
                                  </div>
                                </div>

                                {!n.is_read ? (
                                  <button
                                    type="button"
                                    disabled={markingNotifId === n.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleMarkNotificationRead(n.id);
                                    }}
                                    className="shrink-0 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-cyan-200 hover:bg-white/10 disabled:opacity-40"
                                  >
                                    Mark as Read
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>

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
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 disabled:opacity-60"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{loggingOut ? "Signing out..." : "Logout"}</span>
                </button>
              </div>
            ) : null}
          </header>

          <main className="mx-auto max-w-6xl p-4 sm:p-6 space-y-6">
            {dashError ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-950/30 p-4 text-xs text-rose-200">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span>{dashError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadApprovedDashboard(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 py-1.5 font-semibold text-rose-100 hover:bg-rose-500/25"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            ) : null}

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
                          {student.registration_id || "Pending Approval"}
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
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs font-semibold text-amber-300">
                              {dashboard.nextMeeting.date_label_ist} (
                              {dashboard.nextMeeting.day_name_ist}) ·{" "}
                              {dashboard.nextMeeting.start_time_ist} –{" "}
                              {dashboard.nextMeeting.end_time_ist} IST
                            </p>
                            {dashboard.nextMeeting.status === "IN_PROGRESS" ? (
                              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                                In Progress
                              </span>
                            ) : null}
                            {dashboard.nextMeeting.module_name ? (
                              <span className="rounded-full border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-slate-200">
                                {dashboard.nextMeeting.module_name}
                              </span>
                            ) : null}
                          </div>
                          <h4 className="mt-1 text-base font-bold text-white">
                            {dashboard.nextMeeting.title}
                          </h4>
                          <div className="perfionix-scrollbar mt-1.5 max-h-24 overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-300">
                            {dashboard.nextMeeting.topic}
                          </div>
                          <p className="mt-1.5 text-[11px] text-slate-400">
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

                  {/* Recent Activity (fixed-height scrollable card with 5-per-page pagination) */}
                  <div className="flex h-[390px] flex-col rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-6 lg:col-span-6">
                    {/* Fixed Header */}
                    <div className="flex shrink-0 items-center justify-between gap-2 pb-3 border-b border-white/10">
                      <div className="flex items-center gap-2">
                        <CalendarClock className="h-5 w-5 text-amber-300" />
                        <h3 className="text-base font-bold text-white">
                          Recent Activity
                        </h3>
                      </div>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                        {allRecentActivities.length}{" "}
                        {allRecentActivities.length === 1 ? "item" : "items"}
                      </span>
                    </div>

                    {/* Internally Scrollable Middle Section */}
                    {allRecentActivities.length === 0 ? (
                      <div className="flex flex-1 min-h-0 items-center justify-center py-4">
                        <div className="w-full rounded-2xl border border-white/10 bg-[#090a0f]/85 p-6 text-center text-xs text-slate-400">
                          Your recent assignment submissions, evaluations, and mentor
                          replies will appear here.
                        </div>
                      </div>
                    ) : (
                      <div className="perfionix-scrollbar my-3 flex-1 min-h-0 space-y-2.5 overflow-y-auto overflow-x-hidden pr-1">
                        {pagedRecentActivities.map((act) => (
                          <div
                            key={act.id}
                            className="rounded-xl border border-white/10 bg-[#090a0f]/85 p-3 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-semibold text-white break-words">
                                {act.title}
                              </p>
                              <span className="shrink-0 text-[10px] text-slate-500">
                                {formatIsoToIstDdMmYyyy(act.timestamp)}
                              </span>
                            </div>
                            <p className="mt-1 whitespace-pre-wrap break-words text-slate-400 leading-relaxed">
                              {act.subtitle}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Fixed Bottom Pagination Controls */}
                    {allRecentActivities.length > 0 ? (
                      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[11px]">
                        <span className="text-slate-400">
                          Showing{" "}
                          {(safeRecentActivityPage - 1) * RECENT_ACTIVITY_PAGE_SIZE + 1}–
                          {Math.min(
                            safeRecentActivityPage * RECENT_ACTIVITY_PAGE_SIZE,
                            allRecentActivities.length
                          )}{" "}
                          of {allRecentActivities.length}
                        </span>

                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            disabled={safeRecentActivityPage <= 1}
                            onClick={() =>
                              setRecentActivityPage((p) => Math.max(1, p - 1))
                            }
                            aria-label="Previous activity page"
                            className="inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <ChevronLeft className="h-3 w-3" />
                            <span>Prev</span>
                          </button>

                          {recentActivityPaginationItems.map((entry, idx) =>
                            entry === "ellipsis" ? (
                              <span
                                key={`act-ellipsis-${idx}`}
                                className="px-1 text-slate-500"
                              >
                                …
                              </span>
                            ) : (
                              <button
                                key={entry}
                                type="button"
                                onClick={() => setRecentActivityPage(entry)}
                                className={`min-w-[26px] rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                                  entry === safeRecentActivityPage
                                    ? "border-amber-400 bg-amber-400 text-slate-950"
                                    : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                                }`}
                              >
                                {entry}
                              </button>
                            )
                          )}

                          <button
                            type="button"
                            disabled={
                              safeRecentActivityPage >= totalRecentActivityPages
                            }
                            onClick={() =>
                              setRecentActivityPage((p) =>
                                Math.min(totalRecentActivityPages, p + 1)
                              )
                            }
                            aria-label="Next activity page"
                            className="inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <span>Next</span>
                            <ChevronRight className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {/* =========================================================== */}
            {/* TAB: TASKS (COMING SOON OR START-TO-END ROADMAP)            */}
            {/* =========================================================== */}
            {dashboard && activeTab === "tasks" ? (
              tasksComingSoonMode ? (
                <div className="glass-panel flex min-h-[420px] flex-col items-center justify-center rounded-3xl border border-white/10 p-8 text-center sm:p-12">
                  <div className="relative mb-6 flex h-20 w-20 items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 animate-ping rounded-full bg-amber-400/20"
                      style={{ animationDuration: "2.8s" }}
                    />
                    <span className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-400/20 to-cyan-400/15 shadow-lg shadow-amber-500/10">
                      <Clock className="h-8 w-8 text-amber-300" />
                    </span>
                  </div>
                  <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-cyan-300">
                    {student.cycle?.name || "AI/ML Cohort"}
                  </p>
                  <h2
                    className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    Tasks Coming Soon...
                  </h2>
                  <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">
                    Stay tuned! Your tasks and assignments will be available soon.
                  </p>
                </div>
              ) : (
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
                  {filteredTimelineTasks.map((task, idx) => (
                    <TaskRoadmapCard
                      key={task.id}
                      index={idx}
                      task={task}
                      onSelectAssignment={(assignmentId) => {
                        const match = dashboard.assignments.find(
                          (a) => a.id === assignmentId
                        );
                        setSelectedAssignmentId(assignmentId);
                        setGithubUrlInput(match?.submission?.github_url || "");
                        setBranchInput(match?.submission?.branch_name || "main");
                        setNoteInput(match?.submission?.note || "");
                        setActiveTab("github");
                      }}
                      onPreviewAttachment={(att) => setPreviewDoc(att)}
                    />
                  ))}
                </div>
              </div>
              )
            ) : null}

            {/* =========================================================== */}
            {/* TAB: ASSIGNMENTS                                            */}
            {/* =========================================================== */}
            {dashboard && !tasksComingSoonMode && activeTab === "assignments" ? (
              <div className="flex flex-col gap-4">
                {/* 1 & 2. My Assignments Overview + Statistics Cards */}
                <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 p-4 sm:p-5">
                  <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                    <h2
                      className="text-base font-bold text-white sm:text-lg"
                      style={{ fontFamily: "var(--font-display)" }}
                    >
                      My Assignments
                    </h2>
                    <span className="text-xs font-medium text-slate-400">
                      {dashboard.summary.totalAssignments}{" "}
                      {dashboard.summary.totalAssignments === 1
                        ? "assignment"
                        : "assignments"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-white/10 bg-[#090a0f]/80 px-4 py-3.5">
                      <p className="text-xs font-medium text-slate-400">Total</p>
                      <p className="mt-1 text-2xl font-bold tabular-nums text-white">
                        {String(dashboard.summary.totalAssignments).padStart(
                          2,
                          "0"
                        )}
                      </p>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#090a0f]/80 px-4 py-3.5">
                      <p className="text-xs font-medium text-slate-400">
                        Submitted
                      </p>
                      <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-400">
                        {String(dashboard.summary.completedAssignments).padStart(
                          2,
                          "0"
                        )}
                      </p>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#090a0f]/80 px-4 py-3.5">
                      <p className="text-xs font-medium text-slate-400">
                        Pending
                      </p>
                      <p className="mt-1 text-2xl font-bold tabular-nums text-orange-400">
                        {String(dashboard.summary.pendingAssignments).padStart(
                          2,
                          "0"
                        )}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 3 & 4. Select Assignment Dropdown + Expandable Paginated Searchable List */}
                <PaginatedAssignmentDropdown
                  label="Select Assignment"
                  items={studentDropdownItems}
                  selectedId={activeViewAssignment?.id ?? ""}
                  onSelect={handleSelectViewAssignment}
                  triggerSubtitle={
                    activeViewAssignment
                      ? `${activeViewAssignment.module_name} · Max ${activeViewAssignment.max_marks} marks · Page ${currentAssignmentPage} of ${totalAssignmentPages}`
                      : undefined
                  }
                  searchPlaceholder="Search assignment title or module..."
                  emptyLabel="No assignments published yet"
                  containerClassName="rounded-2xl border border-white/10 bg-[#11131a]/90 p-4"
                />

                {/* Fixed-Size Scrollable Assignment Card + Empty State */}
                {!activeViewAssignment ? (
                  <div className="flex h-[420px] w-full flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#11131a]/90 p-8 text-center backdrop-blur-xl sm:h-[460px]">
                    <BookOpen className="h-10 w-10 text-slate-600" />
                    <p className="mt-3 text-base font-semibold text-white">
                      No assignments published yet
                    </p>
                    <p className="mt-1 max-w-md text-xs text-slate-400">
                      New batch assignments and attachments published by your
                      mentors will appear here automatically.
                    </p>
                  </div>
                ) : (
                  (() => {
                    const a = activeViewAssignment;
                    const sub = a.submission;
                    return (
                      <div className="space-y-4">
                        <div
                          key={a.id}
                          className="flex h-[480px] w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#11131a]/90 shadow-xl backdrop-blur-xl sm:h-[520px]"
                        >
                          {/* Fixed Header */}
                          <div className="shrink-0 border-b border-white/10 px-5 py-4 sm:px-6">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                                    {a.module_name}
                                  </span>
                                  <span className="text-xs text-slate-400">
                                    Max Marks: {a.max_marks}
                                  </span>
                                </div>
                                <h3 className="mt-2 break-words text-base font-bold leading-snug text-white sm:text-lg">
                                  {a.title}
                                </h3>
                              </div>

                              <span
                                className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${
                                  sub?.status === "GRADED"
                                    ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
                                    : sub?.status === "NEEDS_REVISION"
                                      ? "border-rose-400/35 bg-rose-400/15 text-rose-300"
                                      : sub
                                        ? "border-cyan-400/35 bg-cyan-400/15 text-cyan-200"
                                        : "border-amber-400/35 bg-amber-400/15 text-amber-300"
                                }`}
                              >
                                {sub
                                  ? sub.status.replace("_", " ")
                                  : "Not Submitted"}
                              </span>
                            </div>
                          </div>

                          {/* Internally Scrollable Middle Content */}
                          <div className="perfionix-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-5 py-4 sm:px-6">
                            <div>
                              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                Instructions & Deliverables
                              </p>
                              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-300">
                                {a.description}
                              </p>
                            </div>

                            {a.attachments && a.attachments.length > 0 ? (
                              <div className="space-y-2 rounded-xl border border-white/10 bg-[#090a0f]/80 p-3.5">
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                                  <Paperclip className="h-3.5 w-3.5" />
                                  <span>
                                    Assignment Attachments ({a.attachments.length})
                                  </span>
                                </div>
                                <div className="space-y-1.5">
                                  {a.attachments.map((att) => (
                                    <div
                                      key={att.id}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#11131a] px-3 py-2 text-xs"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <p className="truncate font-semibold text-white">
                                          {att.display_name}
                                        </p>
                                        <p className="truncate text-[10px] text-slate-400">
                                          {att.file_extension.toUpperCase()} ·{" "}
                                          {formatFileSize(att.file_size_bytes)}
                                          {att.description
                                            ? ` · ${att.description}`
                                            : ""}
                                        </p>
                                      </div>
                                      <div className="flex shrink-0 items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setPreviewDoc(att)}
                                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10"
                                        >
                                          <Eye className="h-3 w-3" />
                                          <span>Preview</span>
                                        </button>
                                        <a
                                          href={att.download_url}
                                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-400/20"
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

                            {sub ? (
                              <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#090a0f]/85 p-3.5 text-xs">
                                <p className="break-all text-slate-300">
                                  Submitted Repo:{" "}
                                  <a
                                    href={sub.github_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-mono text-cyan-300 hover:underline"
                                  >
                                    {sub.github_url}
                                  </a>{" "}
                                  <span className="text-slate-500">
                                    ({sub.branch_name})
                                  </span>
                                </p>
                                {sub.marks !== null ? (
                                  <p className="font-semibold text-emerald-300">
                                    Marks Awarded: {sub.marks} / {a.max_marks}
                                  </p>
                                ) : null}
                                {sub.feedback ? (
                                  <p className="break-words text-slate-300">
                                    Mentor Feedback: {sub.feedback}
                                  </p>
                                ) : null}
                              </div>
                            ) : null}
                          </div>

                          {/* Fixed Footer */}
                          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#0b0e14]/90 px-5 py-3.5 text-xs text-slate-400 sm:px-6">
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              <span>
                                Published:{" "}
                                {formatIsoToIstDdMmYyyy(a.published_at)}
                              </span>
                              <span>
                                Deadline:{" "}
                                {a.deadline
                                  ? `${formatIsoToIstDdMmYyyy(a.deadline)}, ${formatIsoToIst12HourTime(a.deadline)} IST`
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
                                  {sub
                                    ? "Update GitHub Submission"
                                    : "Submit Assignment"}
                                </span>
                              </button>
                            ) : null}
                          </div>
                        </div>

                        {/* Numbered Pagination Below Card */}
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#11131a]/90 px-4 py-3 backdrop-blur-xl">
                          <span className="text-xs text-slate-400">
                            Assignment{" "}
                            <strong className="text-white">
                              {currentAssignmentPage}
                            </strong>{" "}
                            of{" "}
                            <strong className="text-white">
                              {totalAssignmentPages}
                            </strong>
                          </span>

                          <nav
                            aria-label="Assignments pagination"
                            className="flex flex-wrap items-center gap-1.5"
                          >
                            <button
                              type="button"
                              disabled={currentAssignmentPage <= 1}
                              onClick={() =>
                                handleGoToAssignmentPage(
                                  currentAssignmentPage - 1
                                )
                              }
                              aria-label="Previous assignment"
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#090a0f] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-amber-300/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Previous</span>
                            </button>

                            {paginationItems.map((item, idx) =>
                              item === "ellipsis" ? (
                                <span
                                  key={`ellipsis-${idx}`}
                                  className="px-1.5 text-xs text-slate-500"
                                >
                                  …
                                </span>
                              ) : (
                                <button
                                  key={item}
                                  type="button"
                                  onClick={() => handleGoToAssignmentPage(item)}
                                  aria-current={
                                    item === currentAssignmentPage
                                      ? "page"
                                      : undefined
                                  }
                                  className={`min-w-[32px] rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                                    item === currentAssignmentPage
                                      ? "bg-amber-400 text-slate-950 shadow-sm"
                                      : "border border-white/10 bg-[#090a0f] text-slate-300 hover:border-amber-300/40 hover:text-white"
                                  }`}
                                >
                                  {item}
                                </button>
                              )
                            )}

                            <button
                              type="button"
                              disabled={
                                currentAssignmentPage >= totalAssignmentPages
                              }
                              onClick={() =>
                                handleGoToAssignmentPage(
                                  currentAssignmentPage + 1
                                )
                              }
                              aria-label="Next assignment"
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#090a0f] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-amber-300/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <span className="hidden sm:inline">Next</span>
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </nav>
                        </div>
                      </div>
                    );
                  })()
                )}
              </div>
            ) : null}

            {/* =========================================================== */}
            {/* TAB: GITHUB SUBMIT                                          */}
            {/* =========================================================== */}
            {dashboard && !tasksComingSoonMode && activeTab === "github" ? (() => {
              const recentMap = new Map<string, StudentSubmissionRecord>();
              for (const sub of dashboard.submissions ?? []) {
                if (!recentMap.has(sub.id)) {
                  recentMap.set(sub.id, sub);
                }
              }
              if (recentMap.size === 0) {
                for (const a of dashboard.assignments) {
                  if (a.submission && !recentMap.has(a.submission.id)) {
                    recentMap.set(a.submission.id, {
                      id: a.submission.id,
                      assignment_id: a.id,
                      assignment_title: a.title,
                      assignment_description: a.description,
                      module_name: a.module_name,
                      max_marks: a.max_marks,
                      deadline: a.deadline,
                      attachments: a.attachments.map((att) => ({
                        id: att.id ?? `${a.id}-${att.original_filename}`,
                        display_name: att.display_name,
                        original_filename: att.original_filename,
                        file_extension: att.file_extension,
                        mime_type: att.mime_type,
                        file_size_bytes: att.file_size_bytes ?? 0,
                        preview_url: att.preview_url || att.download_url,
                        download_url: att.download_url,
                      })),
                      github_url: a.submission.github_url,
                      branch_name: a.submission.branch_name,
                      note: a.submission.note,
                      status: a.submission.status,
                      marks: a.submission.marks,
                      feedback: a.submission.feedback,
                      graded_by: a.submission.graded_by,
                      is_late: isSubmissionLate(a.submission.submitted_at, a.deadline),
                      submitted_at: a.submission.submitted_at,
                      updated_at: a.submission.updated_at,
                      graded_at: a.submission.graded_at,
                    });
                  }
                }
              }
              const recentList = Array.from(recentMap.values()).sort(
                (a, b) =>
                  new Date(b.submitted_at).getTime() -
                  new Date(a.submitted_at).getTime()
              );
              const pagedRecent = paginateList(recentList, githubHistoryPage, 5);

              return (
                <div className="space-y-6">
                  <form
                    onSubmit={handleSubmitGithub}
                    className="space-y-4 rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-6"
                  >
                    <div className="flex items-center gap-2">
                      <FolderGit2 className="h-5 w-5 text-amber-300" />
                      <h2 className="text-base font-bold text-white">
                        Submit GitHub Assignment
                      </h2>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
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

                  {/* Recent Assignment History below GitHub form */}
                  <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-white">
                          Recent Assignment History
                        </h3>
                        <p className="text-xs text-slate-400">
                          Latest GitHub assignment submissions synchronized live
                          with your evaluation status.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab("history")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-400 hover:text-slate-950"
                      >
                        <span>View All Submissions</span>
                      </button>
                    </div>

                    {recentList.length === 0 ? (
                      <p className="rounded-xl border border-white/10 bg-[#090a0f]/85 p-6 text-center text-xs text-slate-400">
                        You have not submitted any GitHub repositories yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {pagedRecent.items.map((s) => (
                          <div
                            key={s.id}
                            className="flex flex-col rounded-xl border border-white/10 bg-[#090a0f]/90 p-4 space-y-3 text-xs"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate font-bold text-white">
                                  {s.assignment_title}
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-400">
                                  {s.module_name} · Submitted{" "}
                                  {formatIsoToIstDdMmYyyy(s.submitted_at)},{" "}
                                  {formatIsoToIst12HourTime(s.submitted_at)} IST
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                                    s.status === "GRADED"
                                      ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
                                      : s.status === "NEEDS_REVISION"
                                        ? "border-orange-400/35 bg-orange-400/15 text-orange-300"
                                        : "border-amber-400/35 bg-amber-400/15 text-amber-300"
                                  }`}
                                >
                                  {getSubmissionStatusLabel(s.status, s.is_late)}
                                </span>
                                {s.marks !== null ? (
                                  <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                    Score: {s.marks} / {s.max_marks}
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            <div className="perfionix-scrollbar max-h-20 overflow-y-auto overflow-x-hidden rounded-lg border border-white/10 bg-[#07080d] px-3 py-2">
                              <a
                                href={s.github_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-start gap-1.5 break-all font-mono text-cyan-300 hover:underline"
                              >
                                <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />
                                <span>{s.github_url}</span>
                              </a>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <a
                                href={s.github_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-cyan-200 hover:border-cyan-400/50"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>View Repository</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => setInspectSubmission(s)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/10 px-3 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-400 hover:text-slate-950"
                              >
                                <Eye className="h-3 w-3" />
                                <span>View Submission Details</span>
                              </button>
                            </div>
                          </div>
                        ))}

                        <CompactPaginationBar
                          page={pagedRecent.pagination.page}
                          totalPages={pagedRecent.pagination.totalPages}
                          totalItems={pagedRecent.pagination.totalItems}
                          rangeStart={pagedRecent.pagination.rangeStart}
                          rangeEnd={pagedRecent.pagination.rangeEnd}
                          nounPlural="submissions"
                          onPageChange={(nextPage) => setGithubHistoryPage(nextPage)}
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })() : null}

            {/* =========================================================== */}
            {/* TAB: SUBMISSION HISTORY                                     */}
            {/* =========================================================== */}
            {dashboard && !tasksComingSoonMode && activeTab === "history" ? (
              <StudentSubmissionHistorySection
                onViewDetails={(sub) => setInspectSubmission(sub)}
                onPreviewDocument={(doc) => setPreviewDoc(doc)}
                onSessionRevoked={kickRevokedSession}
              />
            ) : null}

            {/* =========================================================== */}
            {/* TAB: DOUBT DESK                                             */}
            {/* =========================================================== */}
            {dashboard && !tasksComingSoonMode && activeTab === "doubts" ? (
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
                      {(dashboard.modules && dashboard.modules.length > 0
                        ? dashboard.modules.map((m) => m.name)
                        : [...TRAINING_MODULES]
                      ).map((m) => (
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
                    <div className="space-y-4">
                      {/* Filters + Select Doubt History Dropdown */}
                      <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                { key: "ALL", label: "All Doubts" },
                                { key: "PENDING", label: "Pending" },
                                { key: "RESOLVED", label: "Resolved" },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.key}
                                type="button"
                                onClick={() => setStudentDoubtStatusFilter(opt.key)}
                                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                                  studentDoubtStatusFilter === opt.key
                                    ? "border-amber-400 bg-amber-400/15 text-amber-200"
                                    : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]"
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setStudentDoubtSortOrder((prev) =>
                                prev === "NEWEST_FIRST"
                                  ? "OLDEST_FIRST"
                                  : "NEWEST_FIRST"
                              )
                            }
                            className="rounded-lg border border-white/15 bg-[#090a0f]/85 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:border-amber-400/45"
                          >
                            {studentDoubtSortOrder === "NEWEST_FIRST"
                              ? "Newest First"
                              : "Oldest First"}
                          </button>
                        </div>

                        <PaginatedDoubtHistoryDropdown
                          label="Select Doubt History"
                          doubts={studentDoubtHistoryItems}
                          selectedId={activeStudentDoubt?.id ?? ""}
                          onSelect={setSelectedStudentDoubtId}
                          showStudentMeta={false}
                          emptyText="No doubts match this status filter."
                        />
                      </div>

                      {/* Single Fixed-Size Scrollable Doubt Details Card */}
                      {activeStudentDoubt ? (
                        <div
                          key={activeStudentDoubt.id}
                          className="flex flex-col rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-5 space-y-3"
                        >
                          {/* Fixed Header */}
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] text-slate-300">
                                  {activeStudentDoubt.module_name ||
                                    activeStudentDoubt.assignment_title ||
                                    "AI/ML"}
                                </span>
                                <span className="text-[11px] text-slate-500">
                                  {formatIsoToIstDdMmYyyy(
                                    activeStudentDoubt.created_at
                                  )}
                                  ,{" "}
                                  {formatIsoToIst12HourTime(
                                    activeStudentDoubt.created_at
                                  )}{" "}
                                  IST
                                </span>
                              </div>
                              <h3 className="mt-1.5 text-base font-bold text-white break-words">
                                {activeStudentDoubt.title}
                              </h3>
                              {activeStudentDoubt.status === "RESOLVED" &&
                              activeStudentDoubt.resolved_at ? (
                                <p className="mt-0.5 text-[11px] text-emerald-300">
                                  Resolved on{" "}
                                  {formatIsoToIstDdMmYyyy(
                                    activeStudentDoubt.resolved_at
                                  )}
                                  ,{" "}
                                  {formatIsoToIst12HourTime(
                                    activeStudentDoubt.resolved_at
                                  )}{" "}
                                  IST
                                </p>
                              ) : null}
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                              {activeStudentDoubt.has_screenshot &&
                              activeStudentDoubt.screenshot_api_url ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxUrl(
                                      activeStudentDoubt.screenshot_api_url
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#090a0f]/85 px-3 py-1 text-xs font-medium text-cyan-200 hover:border-cyan-400/50"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>View Screenshot</span>
                                </button>
                              ) : null}
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                  activeStudentDoubt.status === "RESOLVED"
                                    ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
                                    : "border-orange-400/40 bg-orange-500/15 text-orange-300"
                                }`}
                              >
                                {activeStudentDoubt.status === "RESOLVED"
                                  ? "RESOLVED"
                                  : "PENDING"}
                              </span>
                            </div>
                          </div>

                          {/* Doubt Description (compact scrollable, preserves line breaks) */}
                          <div className="perfionix-scrollbar max-h-36 overflow-y-auto overflow-x-hidden rounded-xl border border-white/10 bg-[#090a0f]/85 p-3.5">
                            <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-300">
                              {activeStudentDoubt.description}
                            </p>
                          </div>

                          {/* Dedicated Fixed-Size Mentor's Reply Card (~200px scrollable reply body) */}
                          <div className="flex flex-col rounded-2xl border border-cyan-400/20 bg-[#090a0f]/85 p-4 space-y-3">
                            {/* Fixed Header (outside scrollable area) */}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                              <div className="flex items-center gap-2">
                                <MessageSquare className="h-4 w-4 text-amber-300" />
                                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                                  Mentor&apos;s Reply
                                </h4>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-slate-300">
                                  {activeStudentDoubt.replies.length}{" "}
                                  {activeStudentDoubt.replies.length === 1
                                    ? "reply"
                                    : "replies"}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                    activeStudentDoubt.status === "RESOLVED"
                                      ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
                                      : "border-orange-400/40 bg-orange-500/15 text-orange-300"
                                  }`}
                                >
                                  {activeStudentDoubt.status === "RESOLVED"
                                    ? "RESOLVED"
                                    : "PENDING"}
                                </span>
                              </div>
                            </div>

                            {/* Fixed-Height Internally Scrollable Reply Content Area (200px) */}
                            <div className="perfionix-scrollbar h-[200px] space-y-2.5 overflow-y-auto overflow-x-hidden pr-1">
                              {activeStudentDoubt.replies.length > 0 ? (
                                activeStudentDoubt.replies.map((r) => (
                                  <div
                                    key={r.id}
                                    className="rounded-xl border border-cyan-400/20 bg-[#11131a]/90 p-3 text-xs"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-1.5">
                                      <span className="font-semibold text-cyan-200 break-words">
                                        {r.author_name}
                                      </span>
                                      <span className="shrink-0 text-[10px] text-slate-400">
                                        {formatIsoToIstDdMmYyyy(r.created_at)},{" "}
                                        {formatIsoToIst12HourTime(r.created_at)} IST
                                      </span>
                                    </div>
                                    <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed text-slate-200">
                                      {r.message}
                                    </p>
                                  </div>
                                ))
                              ) : (
                                <div className="flex h-full items-center justify-center text-center text-xs text-slate-500">
                                  Awaiting mentor response...
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-white/10 bg-[#11131a]/90 p-8 text-center text-xs text-slate-400">
                          No doubts match the selected status filter.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {/* =========================================================== */}
            {/* TAB: MY PROFILE                                             */}
            {/* =========================================================== */}
            {dashboard && activeTab === "profile" ? (
              <div className="space-y-6 rounded-2xl border border-white/10 bg-[#11131a]/90 backdrop-blur-xl p-6">
                {/* Section Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <h2 className="text-lg font-bold text-white">Student Profile</h2>
                    <p className="text-xs text-slate-400">
                      Manage your personal &amp; academic details and profile photo
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Verified Student</span>
                    </span>
                    {!isEditingProfile ? (
                      <button
                        type="button"
                        onClick={handleStartEditProfile}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit Profile</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {profileFeedback ? (
                  <div
                    role="status"
                    className={`flex items-start gap-2 rounded-xl border p-3.5 text-xs ${
                      profileFeedback.type === "ok"
                        ? "border-emerald-400/35 bg-emerald-950/35 text-emerald-200"
                        : "border-rose-500/40 bg-rose-950/35 text-rose-200"
                    }`}
                  >
                    {profileFeedback.type === "ok" ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    )}
                    <span>{profileFeedback.text}</span>
                  </div>
                ) : null}

                {/* Circular Profile Image Section */}
                <div className="flex flex-col items-start gap-5 rounded-2xl border border-white/10 bg-[#090a0f]/80 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="relative">
                      <StudentAvatar
                        name={student.student_name}
                        imageUrl={student.profile_image_url}
                        sizeClass="h-24 w-24 text-2xl"
                      />
                      <button
                        type="button"
                        disabled={uploadingAvatar || removingAvatar}
                        onClick={() => profileImageInputRef.current?.click()}
                        aria-label="Change profile photo"
                        title={
                          student.profile_image_url ? "Change Photo" : "Upload Photo"
                        }
                        className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border border-[#090a0f] bg-amber-400 text-slate-950 shadow-lg hover:bg-amber-300 disabled:opacity-50"
                      >
                        <Camera className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-base font-bold text-white">
                        {student.student_name}
                      </h3>
                      <p className="font-mono text-xs font-semibold text-cyan-300">
                        Registration ID:{" "}
                        {student.registration_id || "Pending Approval"}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Accepted: JPG, JPEG, PNG, WEBP · Max 5 MB
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={profileImageInputRef}
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      onChange={handleSelectProfileImageFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingAvatar || removingAvatar}
                      onClick={() => profileImageInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-400/25 disabled:opacity-40"
                    >
                      <UploadCloud className="h-3.5 w-3.5" />
                      <span>
                        {student.profile_image_url ? "Change Photo" : "Upload Photo"}
                      </span>
                    </button>

                    {student.profile_image_url ? (
                      <button
                        type="button"
                        disabled={removingAvatar || uploadingAvatar}
                        onClick={() => void handleRemoveProfileImage()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                      >
                        {removingAvatar ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        <span>Remove Photo</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {avatarError ? (
                  <p className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
                    {avatarError}
                  </p>
                ) : null}

                {/* Profile View vs Edit Mode */}
                {isEditingProfile ? (
                  <form onSubmit={handleSaveProfile} className="space-y-6">
                    {/* Editable Fields */}
                    <div className="space-y-4">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                        Editable Personal &amp; Academic Details
                      </h3>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-300">
                            Full Name *
                          </label>
                          <input
                            type="text"
                            required
                            value={profileDraft.student_name}
                            onChange={(e) =>
                              setProfileDraft((p) => ({
                                ...p,
                                student_name: e.target.value,
                              }))
                            }
                            className={`mt-1 w-full rounded-xl border bg-[#090a0f] px-3 py-2.5 text-sm text-white focus:outline-none ${
                              profileFieldErrors.student_name
                                ? "border-rose-500"
                                : "border-white/10 focus:border-amber-400"
                            }`}
                          />
                          {profileFieldErrors.student_name ? (
                            <p className="mt-1 text-xs text-rose-400">
                              {profileFieldErrors.student_name}
                            </p>
                          ) : null}
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-300">
                            College Name *
                          </label>
                          <input
                            type="text"
                            required
                            value={profileDraft.college_name}
                            onChange={(e) =>
                              setProfileDraft((p) => ({
                                ...p,
                                college_name: e.target.value,
                              }))
                            }
                            className={`mt-1 w-full rounded-xl border bg-[#090a0f] px-3 py-2.5 text-sm text-white focus:outline-none ${
                              profileFieldErrors.college_name
                                ? "border-rose-500"
                                : "border-white/10 focus:border-amber-400"
                            }`}
                          />
                          {profileFieldErrors.college_name ? (
                            <p className="mt-1 text-xs text-rose-400">
                              {profileFieldErrors.college_name}
                            </p>
                          ) : null}
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-300">
                            Branch *
                          </label>
                          <input
                            type="text"
                            required
                            list="student-profile-branches"
                            value={profileDraft.branch}
                            onChange={(e) =>
                              setProfileDraft((p) => ({
                                ...p,
                                branch: e.target.value,
                              }))
                            }
                            className={`mt-1 w-full rounded-xl border bg-[#090a0f] px-3 py-2.5 text-sm text-white focus:outline-none ${
                              profileFieldErrors.branch
                                ? "border-rose-500"
                                : "border-white/10 focus:border-amber-400"
                            }`}
                          />
                          <datalist id="student-profile-branches">
                            {BRANCH_OPTIONS.filter((b) => b !== "Other").map((b) => (
                              <option key={b} value={b} />
                            ))}
                          </datalist>
                          {profileFieldErrors.branch ? (
                            <p className="mt-1 text-xs text-rose-400">
                              {profileFieldErrors.branch}
                            </p>
                          ) : null}
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-300">
                            Academic Year
                          </label>
                          <select
                            value={
                              ACADEMIC_YEAR_OPTIONS.includes(
                                profileDraft.academic_year as (typeof ACADEMIC_YEAR_OPTIONS)[number]
                              )
                                ? profileDraft.academic_year
                                : profileDraft.academic_year
                                  ? "Other"
                                  : ""
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              setProfileDraft((p) => ({
                                ...p,
                                academic_year: val === "Other" ? "" : val,
                              }));
                            }}
                            className={`mt-1 w-full rounded-xl border bg-[#090a0f] px-3 py-2.5 text-sm text-white focus:outline-none ${
                              profileFieldErrors.academic_year
                                ? "border-rose-500"
                                : "border-white/10 focus:border-amber-400"
                            }`}
                          >
                            <option value="">Select academic year</option>
                            {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                              <option key={yr} value={yr}>
                                {yr}
                              </option>
                            ))}
                          </select>
                          {profileFieldErrors.academic_year ? (
                            <p className="mt-1 text-xs text-rose-400">
                              {profileFieldErrors.academic_year}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {/* Email Address with Verification Guard */}
                      <div className="rounded-xl border border-white/10 bg-[#090a0f]/75 p-4 space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
                          <div>
                            <label className="block text-xs font-medium text-slate-300">
                              Email Address (Login Credential) *
                            </label>
                            <input
                              type="email"
                              required
                              value={profileDraft.email}
                              onChange={(e) => {
                                setProfileDraft((p) => ({
                                  ...p,
                                  email: e.target.value,
                                }));
                                setEmailVerifyState((prev) => ({
                                  ...prev,
                                  verificationId: "",
                                  verifiedForValue: "",
                                  previewCode: "",
                                  error: null,
                                }));
                              }}
                              className={`mt-1 w-full rounded-xl border bg-[#0e1118] px-3 py-2 text-sm text-white focus:outline-none ${
                                profileFieldErrors.email
                                  ? "border-rose-500"
                                  : "border-white/10 focus:border-amber-400"
                              }`}
                            />
                            {profileFieldErrors.email ? (
                              <p className="mt-1 text-xs text-rose-400">
                                {profileFieldErrors.email}
                              </p>
                            ) : null}
                          </div>

                          {normalizeEmail(profileDraft.email) !== student.email ? (
                            <div className="flex flex-wrap items-center gap-2">
                              {emailVerifyState.verifiedForValue ===
                              normalizeEmail(profileDraft.email) ? (
                                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>New Email Verified</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3 py-2 text-xs font-medium text-amber-200">
                                  <KeyRound className="h-3.5 w-3.5" />
                                  <span>Verification required before saving</span>
                                </span>
                              )}
                            </div>
                          ) : null}
                        </div>

                        {normalizeEmail(profileDraft.email) !== student.email &&
                        emailVerifyState.verifiedForValue !==
                          normalizeEmail(profileDraft.email) ? (
                          <div className="space-y-2.5 border-t border-white/10 pt-3">
                            <div className="flex flex-wrap items-end gap-2">
                              <div className="min-w-[200px] flex-1">
                                <label className="block text-[11px] text-slate-400">
                                  Current Account Password *
                                </label>
                                <input
                                  type="password"
                                  value={emailVerifyState.password}
                                  onChange={(e) =>
                                    setEmailVerifyState((prev) => ({
                                      ...prev,
                                      password: e.target.value,
                                    }))
                                  }
                                  placeholder="Enter password to verify ownership"
                                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#0e1118] px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                                />
                              </div>
                              <button
                                type="button"
                                disabled={emailVerifyState.sending}
                                onClick={() =>
                                  void handleSendContactVerification("email")
                                }
                                className="rounded-lg border border-cyan-400/40 bg-cyan-400/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/25 disabled:opacity-40"
                              >
                                {emailVerifyState.sending
                                  ? "Sending..."
                                  : "Verify & Get Code"}
                              </button>
                            </div>

                            {emailVerifyState.verificationId ? (
                              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0e1118] p-2.5">
                                {emailVerifyState.previewCode ? (
                                  <span className="text-[11px] text-amber-200">
                                    Verification Code:{" "}
                                    <strong className="font-mono text-white">
                                      {emailVerifyState.previewCode}
                                    </strong>
                                  </span>
                                ) : null}
                                <input
                                  type="text"
                                  maxLength={6}
                                  value={emailVerifyState.codeInput}
                                  onChange={(e) =>
                                    setEmailVerifyState((prev) => ({
                                      ...prev,
                                      codeInput: e.target.value,
                                    }))
                                  }
                                  placeholder="Enter 6-digit code"
                                  className="w-36 rounded-lg border border-white/15 bg-[#090a0f] px-2.5 py-1 text-xs font-mono text-white focus:border-amber-400 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={emailVerifyState.confirming}
                                  onClick={() =>
                                    void handleConfirmContactVerification("email")
                                  }
                                  className="rounded-lg bg-emerald-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                                >
                                  {emailVerifyState.confirming
                                    ? "Checking..."
                                    : "Confirm Code"}
                                </button>
                              </div>
                            ) : null}

                            {emailVerifyState.error ? (
                              <p className="text-xs text-rose-400">
                                {emailVerifyState.error}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      {/* Mobile Number with Verification Guard */}
                      <div className="rounded-xl border border-white/10 bg-[#090a0f]/75 p-4 space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
                          <div>
                            <label className="block text-xs font-medium text-slate-300">
                              Mobile Number *
                            </label>
                            <input
                              type="tel"
                              required
                              value={profileDraft.mobile}
                              onChange={(e) => {
                                setProfileDraft((p) => ({
                                  ...p,
                                  mobile: e.target.value,
                                }));
                                setMobileVerifyState((prev) => ({
                                  ...prev,
                                  verificationId: "",
                                  verifiedForValue: "",
                                  previewCode: "",
                                  error: null,
                                }));
                              }}
                              className={`mt-1 w-full rounded-xl border bg-[#0e1118] px-3 py-2 text-sm text-white focus:outline-none ${
                                profileFieldErrors.mobile
                                  ? "border-rose-500"
                                  : "border-white/10 focus:border-amber-400"
                              }`}
                            />
                            {profileFieldErrors.mobile ? (
                              <p className="mt-1 text-xs text-rose-400">
                                {profileFieldErrors.mobile}
                              </p>
                            ) : null}
                          </div>

                          {normalizeMobile(profileDraft.mobile) !== student.mobile ? (
                            <div className="flex flex-wrap items-center gap-2">
                              {mobileVerifyState.verifiedForValue ===
                              normalizeMobile(profileDraft.mobile) ? (
                                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>New Mobile Verified</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3 py-2 text-xs font-medium text-amber-200">
                                  <KeyRound className="h-3.5 w-3.5" />
                                  <span>Verification required before saving</span>
                                </span>
                              )}
                            </div>
                          ) : null}
                        </div>

                        {normalizeMobile(profileDraft.mobile) !== student.mobile &&
                        mobileVerifyState.verifiedForValue !==
                          normalizeMobile(profileDraft.mobile) ? (
                          <div className="space-y-2.5 border-t border-white/10 pt-3">
                            <div className="flex flex-wrap items-end gap-2">
                              <div className="min-w-[200px] flex-1">
                                <label className="block text-[11px] text-slate-400">
                                  Current Account Password *
                                </label>
                                <input
                                  type="password"
                                  value={mobileVerifyState.password}
                                  onChange={(e) =>
                                    setMobileVerifyState((prev) => ({
                                      ...prev,
                                      password: e.target.value,
                                    }))
                                  }
                                  placeholder="Enter password to verify ownership"
                                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#0e1118] px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                                />
                              </div>
                              <button
                                type="button"
                                disabled={mobileVerifyState.sending}
                                onClick={() =>
                                  void handleSendContactVerification("mobile")
                                }
                                className="rounded-lg border border-cyan-400/40 bg-cyan-400/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/25 disabled:opacity-40"
                              >
                                {mobileVerifyState.sending
                                  ? "Sending..."
                                  : "Verify & Get Code"}
                              </button>
                            </div>

                            {mobileVerifyState.verificationId ? (
                              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0e1118] p-2.5">
                                {mobileVerifyState.previewCode ? (
                                  <span className="text-[11px] text-amber-200">
                                    Verification Code:{" "}
                                    <strong className="font-mono text-white">
                                      {mobileVerifyState.previewCode}
                                    </strong>
                                  </span>
                                ) : null}
                                <input
                                  type="text"
                                  maxLength={6}
                                  value={mobileVerifyState.codeInput}
                                  onChange={(e) =>
                                    setMobileVerifyState((prev) => ({
                                      ...prev,
                                      codeInput: e.target.value,
                                    }))
                                  }
                                  placeholder="Enter 6-digit code"
                                  className="w-36 rounded-lg border border-white/15 bg-[#090a0f] px-2.5 py-1 text-xs font-mono text-white focus:border-amber-400 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={mobileVerifyState.confirming}
                                  onClick={() =>
                                    void handleConfirmContactVerification("mobile")
                                  }
                                  className="rounded-lg bg-emerald-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                                >
                                  {mobileVerifyState.confirming
                                    ? "Checking..."
                                    : "Confirm Code"}
                                </button>
                              </div>
                            ) : null}

                            {mobileVerifyState.error ? (
                              <p className="text-xs text-rose-400">
                                {mobileVerifyState.error}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-300">
                            LinkedIn URL (Optional)
                          </label>
                          <input
                            type="url"
                            value={profileDraft.linkedin_url}
                            onChange={(e) =>
                              setProfileDraft((p) => ({
                                ...p,
                                linkedin_url: e.target.value,
                              }))
                            }
                            placeholder="https://www.linkedin.com/in/username"
                            className={`mt-1 w-full rounded-xl border bg-[#090a0f] px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none ${
                              profileFieldErrors.linkedin_url
                                ? "border-rose-500"
                                : "border-white/10 focus:border-amber-400"
                            }`}
                          />
                          {profileFieldErrors.linkedin_url ? (
                            <p className="mt-1 text-xs text-rose-400">
                              {profileFieldErrors.linkedin_url}
                            </p>
                          ) : null}
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-300">
                            GitHub URL (Optional)
                          </label>
                          <input
                            type="url"
                            value={profileDraft.github_url}
                            onChange={(e) =>
                              setProfileDraft((p) => ({
                                ...p,
                                github_url: e.target.value,
                              }))
                            }
                            placeholder="https://github.com/username"
                            className={`mt-1 w-full rounded-xl border bg-[#090a0f] px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none ${
                              profileFieldErrors.github_url
                                ? "border-rose-500"
                                : "border-white/10 focus:border-amber-400"
                            }`}
                          />
                          {profileFieldErrors.github_url ? (
                            <p className="mt-1 text-xs text-rose-400">
                              {profileFieldErrors.github_url}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Read-only System Records */}
                    <div className="rounded-2xl border border-white/10 bg-[#090a0f]/60 p-4 space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                        <Lock className="h-3.5 w-3.5 text-amber-300" />
                        <span>Read-Only Enrollment Records</span>
                      </div>
                      <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                        <div>
                          <p className="text-slate-500">Registration ID</p>
                          <p className="mt-0.5 font-mono font-semibold text-cyan-200">
                            {student.registration_id || "Pending Approval"}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Assigned Batch</p>
                          <p className="mt-0.5 text-slate-200">
                            {student.cycle?.name || "Perfionix Cohort"}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Internship and Mentorship Program</p>
                          <p className="mt-0.5 text-slate-200">
                            {student.internship_course || "AI/ML"}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Registration Date</p>
                          <p className="mt-0.5 text-slate-200">
                            {formatIsoToIstDdMmYyyy(student.created_at)} IST
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Payment Status</p>
                          <p className="mt-0.5 font-semibold text-emerald-300">
                            {latestPayment?.verification_status || "APPROVED"}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Account Approval Status</p>
                          <p className="mt-0.5 font-semibold text-emerald-300">
                            {student.registration_status}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        disabled={profileSaving}
                        className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                      >
                        {profileSaving ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Save className="h-4 w-4" />
                        )}
                        <span>{profileSaving ? "Saving..." : "Save Changes"}</span>
                      </button>

                      <button
                        type="button"
                        disabled={profileSaving}
                        onClick={handleCancelEditProfile}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-40"
                      >
                        <X className="h-4 w-4" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <p className="text-xs text-slate-400">Registration ID</p>
                      <p className="mt-0.5 font-mono text-xs font-semibold text-cyan-200">
                        {student.registration_id || "Pending Approval"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Full Name</p>
                      <p className="mt-0.5 font-semibold text-white">
                        {student.student_name}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Email Address</p>
                      <p className="mt-0.5 break-all text-slate-200">
                        {student.email}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Mobile Number</p>
                      <p className="mt-0.5 text-slate-200">{student.mobile}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">College / University</p>
                      <p className="mt-0.5 text-slate-200">
                        {student.college_name}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Branch</p>
                      <p className="mt-0.5 text-slate-200">{student.branch}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Academic Year</p>
                      <p className="mt-0.5 text-slate-200">
                        {student.academic_year || "Not specified"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Internship and Mentorship Program</p>
                      <p className="mt-0.5 font-semibold text-white">
                        {student.internship_course || "AI/ML"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Assigned Batch</p>
                      <p className="mt-0.5 text-slate-200">
                        {student.cycle?.name || "Perfionix Cohort"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Registration Date</p>
                      <p className="mt-0.5 text-slate-200">
                        {formatIsoToIstDdMmYyyy(student.created_at)} IST
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Payment Status</p>
                      <p className="mt-0.5 font-semibold text-emerald-300">
                        {latestPayment?.verification_status || "APPROVED"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">
                        Account Approval Status
                      </p>
                      <p className="mt-0.5 font-semibold text-emerald-300">
                        {student.registration_status}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Uploaded Resume</p>
                      <p className="mt-0.5 text-slate-200">
                        {student.resume_filename || "Uploaded"}
                      </p>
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
                          ? ` (${formatIsoToIstDdMmYyyy(latestPayment.approved_at)})`
                          : ""}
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
                  </div>
                )}

                <ChangePasswordCard />
              </div>
            ) : null}
          </main>
        </div>
      </div>

      <SubmissionDetailsModal
        submission={inspectSubmission}
        onClose={() => setInspectSubmission(null)}
        onPreviewDocument={(doc) => setPreviewDoc(doc)}
      />

      <DocumentPreviewModal
        documentItem={previewDoc}
        onClose={() => setPreviewDoc(null)}
      />

      <ProfileImageCropModal
        file={cropImageFile}
        uploading={uploadingAvatar}
        uploadProgress={avatarUploadProgress}
        error={avatarError}
        onCancel={() => {
          if (!uploadingAvatar) {
            setCropImageFile(null);
            setAvatarError(null);
          }
        }}
        onConfirmCrop={handleUploadCroppedProfileImage}
      />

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
