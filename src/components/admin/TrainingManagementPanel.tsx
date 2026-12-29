"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUpDown,
  Ban,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FolderGit2,
  Layers,
  Loader2,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  Trash2,
  Video,
  X,
} from "lucide-react";
import {
  PaginatedStudentDropdown,
  type StudentDoubtDropdownOption,
} from "@/components/admin/PaginatedStudentDropdown";
import {
  PaginatedDoubtHistoryDropdown,
  type DoubtHistoryDropdownItem,
} from "@/components/training/PaginatedDoubtHistoryDropdown";
import {
  buildCompactPagination,
  PaginatedAssignmentDropdown,
  type AssignmentDropdownOption,
} from "@/components/training/PaginatedAssignmentDropdown";
import {
  AssignmentAttachmentsManager,
  type AdminAttachmentItem,
} from "@/components/admin/AssignmentAttachmentsManager";
import {
  DocumentPreviewModal,
  formatFileSize,
  type PreviewableDocument,
} from "@/components/admin/DocumentPreviewModal";
import {
  IstDatePicker,
  IstDateTimePicker,
  IstTimePicker,
} from "@/components/admin/IstDateTimePicker";
import {
  ModuleManagementSection,
  type DynamicTrainingModule,
} from "@/components/admin/ModuleManagementSection";
import { AdminSubmissionsWorkspace } from "@/components/admin/AdminSubmissionsWorkspace";
import type { AdminNotificationRecord } from "@/lib/admin-notifications";
import {
  formatIsoToIst12HourTime,
  formatIsoToIstDdMmYyyy,
  formatIsoToIstInputValue,
} from "@/lib/ist-time";
import { TRAINING_BROADCAST_CHANNEL } from "@/lib/student-portal";
import { DEFAULT_MAX_ASSIGNMENT_DOC_MB } from "@/lib/validation";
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
  module_id: string | null;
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
  attachments: AdminAttachmentItem[];
}

interface AdminSubmission {
  id: string;
  assignment_id: string;
  assignment_title: string;
  module_name: string;
  max_marks: number;
  cycle_name: string;
  student_id: string;
  student_registration_id?: string | null;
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
  enrollment_id?: string;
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
  resolved_by: string | null;
  created_at: string;
  replies: Array<{
    id: string;
    author_role: string;
    author_name: string;
    message: string;
    created_at: string;
  }>;
}

type DoubtStatusFilter = "ALL" | "PENDING" | "RESOLVED";
type DoubtSortOrder = "OLDEST_FIRST" | "NEWEST_FIRST";

type MeetingStatusType =
  | "UPCOMING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "ENDED"
  | "CANCELLED";

type MeetingStatusFilter = "ALL" | MeetingStatusType;

const MEETINGS_PAGE_SIZE = 5;

interface AdminMeeting {
  id: string;
  cycle_id: string | null;
  cycle_name: string;
  module_id: string | null;
  module_name: string;
  title: string;
  topic: string;
  meeting_date_ist: string;
  date_label_ist: string;
  day_name_ist: string;
  start_time_ist: string;
  end_time_ist: string;
  start_time_24: string;
  end_time_24: string;
  starts_at: string;
  ends_at: string;
  meeting_link: string;
  instructor_name: string;
  is_active: boolean;
  is_completed: boolean;
  completed_at: string | null;
  is_cancelled: boolean;
  cancelled_at: string | null;
  status: MeetingStatusType;
}

type TabKey = "assignments" | "modules" | "submissions" | "doubts" | "meetings";

function makeClientRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface ToastItem {
  id: string;
  type: "success" | "error";
  message: string;
}

export function TrainingManagementPanel() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>("assignments");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [selectedCycleId, setSelectedCycleId] = useState<string>("");
  const [cycles, setCycles] = useState<CycleItem[]>([]);
  const [modules, setModules] = useState<DynamicTrainingModule[]>([]);
  const [assignments, setAssignments] = useState<AdminAssignment[]>([]);
  const [submissions, setSubmissions] = useState<AdminSubmission[]>([]);
  const [doubts, setDoubts] = useState<AdminDoubt[]>([]);
  const [meetings, setMeetings] = useState<AdminMeeting[]>([]);
  const [maxAttachmentSizeMb, setMaxAttachmentSizeMb] = useState(
    DEFAULT_MAX_ASSIGNMENT_DOC_MB
  );
  const [maxAttachmentSizeBytes, setMaxAttachmentSizeBytes] = useState(
    DEFAULT_MAX_ASSIGNMENT_DOC_MB * 1024 * 1024
  );
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Assignment form state
  const [aCycleId, setACycleId] = useState("");
  const [aTitle, setATitle] = useState("");
  const [aModuleId, setAModuleId] = useState<string>("");
  const [aDescription, setADescription] = useState("");
  const [aDeadline, setADeadline] = useState("");
  const [aMaxMarks, setAMaxMarks] = useState("100");
  const [draftAttachments, setDraftAttachments] = useState<AdminAttachmentItem[]>([]);
  const [createUploadState, setCreateUploadState] = useState({
    isUploading: false,
    failedCount: 0,
  });
  const [editUploadState, setEditUploadState] = useState({
    isUploading: false,
    failedCount: 0,
  });
  const publishRequestIdRef = useRef<string>(makeClientRequestId());
  const overviewSeqRef = useRef(0);

  // Published assignment selector & editor state
  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null);
  const [confirmDeleteAssignment, setConfirmDeleteAssignment] =
    useState<AdminAssignment | null>(null);
  const [editDraft, setEditDraft] = useState({
    cycleId: "ALL",
    moduleId: "",
    moduleName: "",
    title: "",
    description: "",
    deadline: "",
    maxMarks: "100",
  });
  const [previewDocument, setPreviewDocument] =
    useState<PreviewableDocument | null>(null);

  const [focusSubmissionId, setFocusSubmissionId] = useState<string | null>(null);
  const [adminNotifications, setAdminNotifications] = useState<AdminNotificationRecord[]>([]);
  const [adminUnreadCount, setAdminUnreadCount] = useState(0);
  const [adminNotifsOpen, setAdminNotifsOpen] = useState(false);
  const adminNotifsRef = useRef<HTMLDivElement | null>(null);

  // Doubt reply drafts & Students Doubts filters/pagination state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [selectedDoubtStudentId, setSelectedDoubtStudentId] = useState<string>("ALL");
  const [doubtBatchFilter, setDoubtBatchFilter] = useState<string>("ALL");
  const [doubtModuleFilter, setDoubtModuleFilter] = useState<string>("ALL");
  const [doubtStatusFilter, setDoubtStatusFilter] = useState<DoubtStatusFilter>("ALL");
  const [doubtSortOrder, setDoubtSortOrder] = useState<DoubtSortOrder>("OLDEST_FIRST");
  const [selectedAdminDoubtId, setSelectedAdminDoubtId] = useState<string>("");
  const [confirmResolveDoubt, setConfirmResolveDoubt] = useState<AdminDoubt | null>(null);

  // Meeting form & history state
  const [mCycleId, setMCycleId] = useState("");
  const [mModuleId, setMModuleId] = useState("");
  const [mTitle, setMTitle] = useState("");
  const [mTopic, setMTopic] = useState("");
  const [mDateIst, setMDateIst] = useState("");
  const [mStartIst, setMStartIst] = useState("19:00");
  const [mEndIst, setMEndIst] = useState("20:30");
  const [mLink, setMLink] = useState("");
  const [mInstructor, setMInstructor] = useState("Perfionix AI Mentor");
  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null);
  const [confirmCancelMeeting, setConfirmCancelMeeting] =
    useState<AdminMeeting | null>(null);
  const [meetingFilter, setMeetingFilter] = useState<MeetingStatusFilter>("ALL");
  const [meetingSearch, setMeetingSearch] = useState("");
  const [meetingPage, setMeetingPage] = useState(1);
  const meetingRequestIdRef = useRef<string>(makeClientRequestId());
  const meetingFormRef = useRef<HTMLFormElement | null>(null);

  const fetchOverview = useCallback(async (silent = false) => {
    const seq = ++overviewSeqRef.current;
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
        headers: { "Cache-Control": "no-cache" },
      });
      if (!res.ok) throw new Error("Unable to load training workspace.");
      const data = await res.json();
      if (seq !== overviewSeqRef.current) return;
      const nextAssignments: AdminAssignment[] = data.assignments || [];
      const nextModules: DynamicTrainingModule[] = data.modules || [];
      setCycles(data.cycles || []);
      setModules(nextModules);
      setAssignments(nextAssignments);
      setSubmissions(data.submissions || []);
      setDoubts(data.doubts || []);
      setMeetings(data.meetings || []);
      if (typeof data.maxAttachmentSizeMb === "number") {
        setMaxAttachmentSizeMb(data.maxAttachmentSizeMb);
      }
      if (typeof data.maxAttachmentSizeBytes === "number") {
        setMaxAttachmentSizeBytes(data.maxAttachmentSizeBytes);
      }

      if (nextModules.length > 0) {
        setAModuleId((prev) =>
          prev && nextModules.some((m) => m.id === prev) ? prev : nextModules[0].id
        );
      }

      setSelectedAssignmentId((prev) => {
        if (nextAssignments.length === 0) return "";
        if (prev && nextAssignments.some((item) => item.id === prev)) {
          return prev;
        }
        return nextAssignments[0].id;
      });
      setEditingAssignmentId((prev) =>
        prev && nextAssignments.some((item) => item.id === prev) ? prev : null
      );

      if (data.cycles?.length > 0) {
        setACycleId((prev) => prev || data.cycles[0].id);
        setMCycleId((prev) => prev || data.cycles[0].id);
      }

      const notifRes = await fetch("/api/admin/notifications", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      }).catch(() => null);
      if (notifRes?.ok) {
        const notifData = await notifRes.json().catch(() => null);
        if (notifData) {
          setAdminNotifications(notifData.notifications || []);
          setAdminUnreadCount(Number(notifData.unreadCount ?? 0));
        }
      }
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
    !previewImageUrl &&
      !previewDocument &&
      !busyKey &&
      !editingAssignmentId &&
      !confirmDeleteAssignment &&
      !editingMeetingId &&
      !confirmCancelMeeting &&
      !confirmResolveDoubt
  );

  useEffect(() => {
    if (!adminNotifsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        adminNotifsRef.current &&
        !adminNotifsRef.current.contains(e.target as Node)
      ) {
        setAdminNotifsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAdminNotifsOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [adminNotifsOpen]);

  const handleCreateUploadStateChange = useCallback(
    (state: { isUploading: boolean; failedCount: number }) => {
      setCreateUploadState(state);
    },
    []
  );

  const handleEditUploadStateChange = useCallback(
    (state: { isUploading: boolean; failedCount: number }) => {
      setEditUploadState(state);
    },
    []
  );

  const pushToast = useCallback((type: "success" | "error", message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const broadcastTrainingUpdate = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem("perfionix_training_sync", String(Date.now()));
    } catch {
      // Ignore storage restriction
    }
    if (!("BroadcastChannel" in window)) {
      return;
    }
    try {
      const channel = new BroadcastChannel(TRAINING_BROADCAST_CHANNEL);
      channel.postMessage({ type: "TRAINING_UPDATED", ts: Date.now() });
      channel.close();
    } catch {
      // Ignore cross-tab broadcast errors on restricted contexts
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === "perfionix_training_sync") {
        void fetchOverview(true);
      }
    };
    window.addEventListener("storage", onStorage);
    let channel: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      try {
        channel = new BroadcastChannel(TRAINING_BROADCAST_CHANNEL);
        channel.onmessage = (event) => {
          if (event.data?.type === "TRAINING_UPDATED") {
            void fetchOverview(true);
          }
        };
      } catch {
        // Ignore restricted context
      }
    }
    return () => {
      window.removeEventListener("storage", onStorage);
      channel?.close();
    };
  }, [fetchOverview]);

  const assignmentDropdownItems = useMemo<AssignmentDropdownOption[]>(
    () =>
      assignments.map((a) => ({
        id: a.id,
        title: a.title,
        subtitle: `${a.cycle_name} · ${a.module_name} · Max ${a.max_marks} marks`,
        searchText: `${a.title} ${a.module_name} ${a.cycle_name} ${a.description}`,
      })),
    [assignments]
  );

  const selectedAssignment = useMemo(() => {
    if (assignments.length === 0) return null;
    return (
      assignments.find((a) => a.id === selectedAssignmentId) ?? assignments[0]
    );
  }, [assignments, selectedAssignmentId]);

  const handleStartEdit = (assignment: AdminAssignment) => {
    setError(null);
    setNotice(null);
    setEditingAssignmentId(assignment.id);
    const matchedMod =
      modules.find((m) => m.id === assignment.module_id) ??
      modules.find(
        (m) => m.name.toLowerCase() === assignment.module_name.toLowerCase()
      );
    setEditDraft({
      cycleId: assignment.cycle_id ?? "ALL",
      moduleId: matchedMod?.id ?? modules[0]?.id ?? "",
      moduleName: matchedMod?.name ?? assignment.module_name,
      title: assignment.title,
      description: assignment.description,
      deadline: formatIsoToIstInputValue(assignment.deadline),
      maxMarks: String(assignment.max_marks),
    });
  };

  const handleCancelEdit = () => {
    setEditingAssignmentId(null);
    setError(null);
  };

  const handleSelectAssignment = (id: string) => {
    setSelectedAssignmentId(id);
    if (editingAssignmentId && editingAssignmentId !== id) {
      setEditingAssignmentId(null);
    }
  };

  const handleSaveAssignmentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAssignmentId || busyKey) return;

    if (editUploadState.isUploading) {
      setError("Please wait for all document uploads to complete before saving changes.");
      return;
    }
    if (editUploadState.failedCount > 0) {
      setError("One or more document uploads failed. Retry or dismiss failed uploads before saving.");
      return;
    }

    const trimmedTitle = editDraft.title.trim();
    const trimmedDesc = editDraft.description.trim();
    const parsedMarks = Number(editDraft.maxMarks);

    if (trimmedTitle.length < 3 || trimmedTitle.length > 160) {
      setError("Assignment title must be between 3 and 160 characters.");
      return;
    }
    if (trimmedDesc.length < 10) {
      setError("Assignment instructions must be at least 10 characters.");
      return;
    }
    if (!Number.isInteger(parsedMarks) || parsedMarks < 1 || parsedMarks > 1000) {
      setError("Max marks must be a whole number between 1 and 1000.");
      return;
    }

    const targetAssignment = assignments.find((a) => a.id === editingAssignmentId);

    setBusyKey(`edit-a-${editingAssignmentId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/admin/training/assignments/${editingAssignmentId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            cycleId: editDraft.cycleId,
            moduleId: editDraft.moduleId || undefined,
            moduleName: editDraft.moduleName,
            title: trimmedTitle,
            description: trimmedDesc,
            deadline: editDraft.deadline ? editDraft.deadline : null,
            maxMarks: parsedMarks,
            attachmentIds: targetAssignment
              ? targetAssignment.attachments.map((att) => att.id)
              : undefined,
          }),
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Failed to update assignment.");
      }
      const updatedItem: AdminAssignment | undefined = body.assignment;
      if (updatedItem) {
        setAssignments((prev) =>
          prev.map((a) => (a.id === updatedItem.id ? updatedItem : a))
        );
      }
      setEditingAssignmentId(null);
      setNotice("Assignment updated successfully.");
      pushToast("success", "Assignment updated successfully.");
      broadcastTrainingUpdate();
      router.refresh();
      await fetchOverview(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to complete operation. Please try again.";
      setError(msg);
      pushToast("error", msg || "Failed to complete operation. Please try again.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyKey) return;

    if (createUploadState.isUploading) {
      setError("Please wait for document uploads to finish before publishing.");
      return;
    }
    if (createUploadState.failedCount > 0) {
      setError("One or more document uploads failed. Retry or dismiss failed uploads before publishing.");
      return;
    }

    setBusyKey("create-assignment");
    setError(null);
    setNotice(null);
    try {
      const selectedMod =
        modules.find((m) => m.id === aModuleId) ?? modules[0] ?? null;
      const res = await fetch("/api/admin/training/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          cycleId: aCycleId,
          title: aTitle,
          moduleId: selectedMod?.id || undefined,
          moduleName: selectedMod?.name || "",
          description: aDescription,
          deadline: aDeadline || null,
          maxMarks: Number(aMaxMarks) || 100,
          isPublished: true,
          clientRequestId: publishRequestIdRef.current,
          attachmentIds: draftAttachments.map((att) => att.id),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed to publish assignment.");

      const created: AdminAssignment | undefined = body.assignment;
      if (created?.id) {
        if (selectedCycleId && created.cycle_id !== selectedCycleId) {
          setSelectedCycleId("");
        }
        // Append newly published assignment at the end matching published_at ASC order
        setAssignments((prev) => [
          ...prev.filter((item) => item.id !== created.id),
          created,
        ]);
        setSelectedAssignmentId(created.id);
      }
      // Rotate request ID after confirmed persistence so retries never duplicate
      publishRequestIdRef.current = makeClientRequestId();
      setEditingAssignmentId(null);
      setATitle("");
      setADescription("");
      setADeadline("");
      setDraftAttachments([]);
      setNotice("Assignment published successfully.");
      pushToast("success", "Assignment published successfully.");
      broadcastTrainingUpdate();
      router.refresh();
      await fetchOverview(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to complete operation. Please try again.";
      setError(msg);
      pushToast("error", msg || "Failed to complete operation. Please try again.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmDeleteAssignment = async () => {
    if (!confirmDeleteAssignment || busyKey) return;
    const target = confirmDeleteAssignment;
    setBusyKey(`del-a-${target.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/training/assignments/${target.id}`, {
        method: "DELETE",
        cache: "no-store",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Failed to delete assignment.");
      }

      setConfirmDeleteAssignment(null);
      if (editingAssignmentId === target.id) {
        setEditingAssignmentId(null);
      }
      setAssignments((prev) => {
        const remaining = prev.filter((item) => item.id !== target.id);
        setSelectedAssignmentId((curr) =>
          curr === target.id || !remaining.some((item) => item.id === curr)
            ? (remaining[0]?.id ?? "")
            : curr
        );
        return remaining;
      });

      setNotice(body.message || "Assignment deleted successfully.");
      pushToast("success", "Assignment deleted successfully.");
      broadcastTrainingUpdate();
      router.refresh();
      await fetchOverview(true);
    } catch (err) {
      setConfirmDeleteAssignment(null);
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to complete operation. Please try again.";
      setError(msg);
      pushToast("error", msg || "Failed to complete operation. Please try again.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleMarkAdminNotificationRead = async (notificationId?: string) => {
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          notificationId
            ? { action: "mark_read", notificationId }
            : { action: "mark_all_read" }
        ),
      });
      if (!res.ok) return;
      const body = await res.json();
      setAdminNotifications(body.notifications || []);
      setAdminUnreadCount(Number(body.unreadCount ?? 0));
    } catch {
      // Ignore notification mark error
    }
  };

  const doubtStats = useMemo(() => {
    const total = doubts.length;
    const resolved = doubts.filter((d) => d.status === "RESOLVED").length;
    const pending = total - resolved;
    const uniqueStudentIds = new Set(doubts.map((d) => d.student_id));
    return {
      total,
      pending,
      resolved,
      studentsCount: uniqueStudentIds.size,
    };
  }, [doubts]);

  const doubtStudentOptions = useMemo<StudentDoubtDropdownOption[]>(() => {
    const grouped = new Map<string, StudentDoubtDropdownOption>();
    for (const d of doubts) {
      const existing = grouped.get(d.student_id);
      if (existing) {
        existing.totalDoubts += 1;
        if (d.status === "PENDING") {
          existing.pendingDoubts += 1;
        } else {
          existing.resolvedDoubts += 1;
        }
      } else {
        grouped.set(d.student_id, {
          studentId: d.student_id,
          enrollmentId: d.enrollment_id || d.student_id,
          studentName: d.student_name,
          studentEmail: d.student_email,
          cycleName: d.cycle_name || "Unassigned",
          totalDoubts: 1,
          pendingDoubts: d.status === "PENDING" ? 1 : 0,
          resolvedDoubts: d.status === "RESOLVED" ? 1 : 0,
        });
      }
    }
    return Array.from(grouped.values()).sort((a, b) => {
      if (b.pendingDoubts !== a.pendingDoubts) {
        return b.pendingDoubts - a.pendingDoubts;
      }
      const nameDiff = a.studentName.localeCompare(b.studentName);
      return nameDiff !== 0 ? nameDiff : a.studentId.localeCompare(b.studentId);
    });
  }, [doubts]);

  useEffect(() => {
    if (
      selectedDoubtStudentId !== "ALL" &&
      !doubtStudentOptions.some((s) => s.studentId === selectedDoubtStudentId)
    ) {
      setSelectedDoubtStudentId("ALL");
    }
  }, [doubtStudentOptions, selectedDoubtStudentId]);

  const doubtModuleFilterOptions = useMemo(() => {
    const names = new Set<string>();
    for (const mod of modules) {
      if (mod.name.trim()) names.add(mod.name.trim());
    }
    for (const d of doubts) {
      if (d.module_name?.trim()) names.add(d.module_name.trim());
    }
    return Array.from(names);
  }, [modules, doubts]);

  const doubtBatchFilterOptions = useMemo(() => {
    const batches = new Map<string, string>();
    for (const c of cycles) {
      batches.set(c.id, c.name);
    }
    for (const d of doubts) {
      if (d.cycle_id && d.cycle_name) {
        batches.set(d.cycle_id, d.cycle_name);
      }
    }
    return Array.from(batches.entries()).map(([id, name]) => ({ id, name }));
  }, [cycles, doubts]);

  const filteredDoubts = useMemo(() => {
    const list = doubts.filter((d) => {
      if (selectedDoubtStudentId !== "ALL" && d.student_id !== selectedDoubtStudentId) {
        return false;
      }
      if (doubtBatchFilter !== "ALL" && (d.cycle_id ?? "UNASSIGNED") !== doubtBatchFilter) {
        return false;
      }
      if (
        doubtModuleFilter !== "ALL" &&
        (d.module_name?.trim() || "General").toLowerCase() !==
          doubtModuleFilter.toLowerCase()
      ) {
        return false;
      }
      if (doubtStatusFilter !== "ALL" && d.status !== doubtStatusFilter) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const diff =
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      if (diff !== 0) {
        return doubtSortOrder === "OLDEST_FIRST" ? diff : -diff;
      }
      return doubtSortOrder === "OLDEST_FIRST"
        ? a.id.localeCompare(b.id)
        : b.id.localeCompare(a.id);
    });

    return list;
  }, [
    doubts,
    selectedDoubtStudentId,
    doubtBatchFilter,
    doubtModuleFilter,
    doubtStatusFilter,
    doubtSortOrder,
  ]);

  const adminDoubtHistoryItems = useMemo<DoubtHistoryDropdownItem[]>(
    () =>
      filteredDoubts.map((d) => ({
        id: d.id,
        title: d.title,
        studentName: d.student_name,
        enrollmentId: d.enrollment_id || d.student_id,
        moduleName: d.module_name || d.assignment_title || "General",
        batchName: d.cycle_name,
        submittedDateLabel: `${formatIsoToIstDdMmYyyy(d.created_at)}, ${formatIsoToIst12HourTime(d.created_at)} IST`,
        status: d.status,
        repliesCount: d.replies.length,
        searchText: `${d.student_name} ${d.enrollment_id || d.student_id} ${d.student_email} ${d.title} ${d.description} ${d.module_name || ""} ${d.assignment_title || ""} ${d.cycle_name} ${d.status}`,
      })),
    [filteredDoubts]
  );

  const selectedAdminDoubt = useMemo(() => {
    if (filteredDoubts.length === 0) return null;
    return (
      filteredDoubts.find((d) => d.id === selectedAdminDoubtId) ??
      filteredDoubts[0]
    );
  }, [filteredDoubts, selectedAdminDoubtId]);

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
      setConfirmResolveDoubt(null);
      const msg =
        markStatus === "RESOLVED"
          ? "Doubt marked as resolved and student notified."
          : markStatus === "PENDING"
            ? "Doubt reopened."
            : "Reply sent and student notified.";
      setNotice(msg);
      pushToast("success", msg);
      broadcastTrainingUpdate();
      await fetchOverview(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Doubt update failed.";
      setError(msg);
      pushToast("error", msg);
    } finally {
      setBusyKey(null);
    }
  };

  const meetingCountsByStatus = useMemo(() => {
    const counts: Record<MeetingStatusFilter, number> = {
      ALL: meetings.length,
      UPCOMING: 0,
      IN_PROGRESS: 0,
      COMPLETED: 0,
      ENDED: 0,
      CANCELLED: 0,
    };
    for (const m of meetings) {
      counts[m.status] += 1;
    }
    return counts;
  }, [meetings]);

  const filteredMeetings = useMemo(() => {
    const q = meetingSearch.trim().toLowerCase();
    return meetings.filter((m) => {
      if (meetingFilter !== "ALL" && m.status !== meetingFilter) {
        return false;
      }
      if (!q) return true;
      const haystack =
        `${m.title} ${m.topic} ${m.cycle_name} ${m.module_name} ${m.instructor_name} ${m.date_label_ist} ${m.status}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [meetings, meetingFilter, meetingSearch]);

  const totalMeetingPages = Math.max(
    1,
    Math.ceil(filteredMeetings.length / MEETINGS_PAGE_SIZE)
  );
  const safeMeetingPage = Math.min(Math.max(1, meetingPage), totalMeetingPages);
  const pagedMeetings = useMemo(() => {
    const start = (safeMeetingPage - 1) * MEETINGS_PAGE_SIZE;
    return filteredMeetings.slice(start, start + MEETINGS_PAGE_SIZE);
  }, [filteredMeetings, safeMeetingPage]);

  const meetingPaginationNumbers = useMemo(
    () => buildCompactPagination(totalMeetingPages, safeMeetingPage),
    [totalMeetingPages, safeMeetingPage]
  );

  const resetMeetingForm = useCallback(() => {
    setEditingMeetingId(null);
    setMTitle("");
    setMTopic("");
    setMModuleId("");
    setMDateIst("");
    setMStartIst("19:00");
    setMEndIst("20:30");
    setMLink("");
    setMInstructor("Perfionix AI Mentor");
    if (cycles.length > 0) {
      setMCycleId(cycles[0].id);
    }
    meetingRequestIdRef.current = makeClientRequestId();
  }, [cycles]);

  const handleStartEditMeeting = (meeting: AdminMeeting) => {
    setError(null);
    setNotice(null);
    setEditingMeetingId(meeting.id);
    setMCycleId(meeting.cycle_id ?? "ALL");
    setMModuleId(meeting.module_id ?? "");
    setMTitle(meeting.title);
    setMTopic(meeting.topic);
    setMDateIst(meeting.meeting_date_ist);
    setMStartIst(meeting.start_time_24 || "19:00");
    setMEndIst(meeting.end_time_24 || "20:30");
    setMLink(meeting.meeting_link);
    setMInstructor(meeting.instructor_name || "Perfionix AI Mentor");
    meetingFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleSubmitMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyKey) return;

    if (!mDateIst) {
      const msg = "Please select a meeting date (DD/MM/YYYY IST).";
      setError(msg);
      pushToast("error", msg);
      return;
    }

    const actionKey = editingMeetingId ? "save-meeting" : "create-meeting";
    setBusyKey(actionKey);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        cycleId: mCycleId || "ALL",
        moduleId: mModuleId || null,
        title: mTitle,
        topic: mTopic,
        meetingDateIst: mDateIst,
        startTimeIst: mStartIst,
        endTimeIst: mEndIst,
        meetingLink: mLink,
        instructorName: mInstructor,
        ...(editingMeetingId ? {} : { clientRequestId: meetingRequestIdRef.current }),
      };

      const res = await fetch(
        editingMeetingId
          ? `/api/admin/training/meetings/${editingMeetingId}`
          : "/api/admin/training/meetings",
        {
          method: editingMeetingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          body.error ||
            (editingMeetingId
              ? "Unable to update meeting."
              : "Unable to schedule meeting.")
        );
      }

      const successMsg = editingMeetingId
        ? "Meeting updated successfully."
        : "Meeting scheduled successfully.";
      resetMeetingForm();
      setNotice(successMsg);
      pushToast("success", successMsg);
      broadcastTrainingUpdate();
      await fetchOverview(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Meeting save failed.";
      setError(msg);
      pushToast("error", msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleMarkMeetingCompleted = async (meeting: AdminMeeting) => {
    if (busyKey) return;
    setBusyKey(`complete-m-${meeting.id}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/training/meetings/${meeting.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_completed" }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Unable to mark meeting as completed.");
      }
      const msg = `"${meeting.title}" marked as completed.`;
      setNotice(msg);
      pushToast("success", msg);
      broadcastTrainingUpdate();
      await fetchOverview(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Update failed.";
      setError(msg);
      pushToast("error", msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmCancelMeeting = async () => {
    if (busyKey || !confirmCancelMeeting) return;
    const target = confirmCancelMeeting;
    setBusyKey(`cancel-m-${target.id}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/training/meetings/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Failed to cancel meeting.");
      }
      if (editingMeetingId === target.id) {
        resetMeetingForm();
      }
      setConfirmCancelMeeting(null);
      const msg = `"${target.title}" has been cancelled.`;
      setNotice(msg);
      pushToast("success", msg);
      broadcastTrainingUpdate();
      await fetchOverview(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Cancellation failed.";
      setError(msg);
      pushToast("error", msg);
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
                key: "modules",
                label: "Manage Modules",
                count: modules.length,
                icon: Layers,
              },
              {
                key: "submissions",
                label: "Student Submissions",
                count: submissions.length,
                icon: FolderGit2,
              },
              {
                key: "doubts",
                label: "Students Doubts",
                count: doubts.filter((d) => d.status === "PENDING").length,
                icon: MessageSquare,
              },
              {
                key: "meetings",
                label: "Schedule Meeting",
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

        <div className="flex flex-wrap items-center gap-3">
          <div ref={adminNotifsRef} className="relative">
            <button
              type="button"
              onClick={() => setAdminNotifsOpen((p) => !p)}
              aria-expanded={adminNotifsOpen}
              aria-label="Submission Notifications"
              className="relative inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#090a0f] px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-400/50"
            >
              <Bell className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden sm:inline">Alerts</span>
              {adminUnreadCount > 0 ? (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold leading-none text-slate-950">
                  {adminUnreadCount > 99 ? "99+" : adminUnreadCount}
                </span>
              ) : null}
            </button>

            {adminNotifsOpen ? (
              <div className="absolute left-0 top-full z-[60] mt-2 flex max-h-[340px] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] shadow-2xl">
                <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-white">
                    Submission Alerts
                  </span>
                  <button
                    type="button"
                    disabled={adminUnreadCount === 0}
                    onClick={() => void handleMarkAdminNotificationRead()}
                    className="text-[11px] font-semibold text-amber-300 hover:underline disabled:opacity-40"
                  >
                    Mark All Read
                  </button>
                </div>
                <div className="perfionix-scrollbar min-h-0 flex-1 divide-y divide-white/10 overflow-y-auto">
                  {adminNotifications.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-slate-400">
                      No recent submission alerts.
                    </p>
                  ) : (
                    adminNotifications.map((n) => (
                      <div
                        key={n.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (!n.is_read) {
                            void handleMarkAdminNotificationRead(n.id);
                          }
                          setActiveTab("submissions");
                          if (n.submission_id) {
                            setFocusSubmissionId(n.submission_id);
                          }
                          setAdminNotifsOpen(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            if (!n.is_read) {
                              void handleMarkAdminNotificationRead(n.id);
                            }
                            setActiveTab("submissions");
                            if (n.submission_id) {
                              setFocusSubmissionId(n.submission_id);
                            }
                            setAdminNotifsOpen(false);
                          }
                        }}
                        className={`cursor-pointer px-4 py-3 text-left transition hover:bg-white/[0.04] ${
                          n.is_read ? "opacity-75" : "bg-amber-400/[0.06]"
                        }`}
                      >
                        <p className="text-xs font-bold text-white">{n.title}</p>
                        <p className="mt-0.5 break-words text-[11px] text-slate-300">
                          {n.message}
                        </p>
                        <p className="mt-1 text-[10px] text-slate-500">
                          {formatIsoToIstDdMmYyyy(n.created_at)} ·{" "}
                          {formatIsoToIst12HourTime(n.created_at)} IST
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}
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
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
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
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-300">
                  Module *
                </label>
                <button
                  type="button"
                  onClick={() => setActiveTab("modules")}
                  className="text-[11px] font-semibold text-amber-300 hover:underline"
                >
                  Manage Modules
                </button>
              </div>
              <select
                required
                value={aModuleId}
                onChange={(e) => setAModuleId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white focus:border-amber-300 focus:outline-none"
              >
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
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

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Deadline (IST — DD/MM/YYYY · 12h AM/PM)
                </label>
                <IstDateTimePicker
                  value={aDeadline}
                  onChange={setADeadline}
                  disabled={busyKey === "create-assignment"}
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

            <AssignmentAttachmentsManager
              assignmentId={null}
              attachments={draftAttachments}
              maxFileSizeBytes={maxAttachmentSizeBytes}
              maxFileSizeMb={maxAttachmentSizeMb}
              disabled={busyKey === "create-assignment"}
              onAttachmentsChange={setDraftAttachments}
              onPreview={setPreviewDocument}
              onUploadStateChange={handleCreateUploadStateChange}
              onSyncNotice={(msg) => msg && setNotice(msg)}
              onSyncError={(msg) => msg && setError(msg)}
            />

            <button
              type="submit"
              disabled={
                busyKey === "create-assignment" || createUploadState.isUploading
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              {busyKey === "create-assignment" ||
              createUploadState.isUploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>
                {createUploadState.isUploading
                  ? "Uploading Documents..."
                  : busyKey === "create-assignment"
                    ? "Publishing Assignment..."
                    : "Publish Assignment"}
              </span>
            </button>
          </form>

          <div className="flex min-w-0 flex-col gap-3 lg:col-span-7">
            <PaginatedAssignmentDropdown
              label="Select Published Assignment"
              items={assignmentDropdownItems}
              selectedId={selectedAssignment?.id ?? ""}
              onSelect={handleSelectAssignment}
              searchPlaceholder="Search by title, module, or batch..."
              emptyLabel="No assignments published yet"
              containerClassName="rounded-2xl border border-white/10 bg-[#0e1118] p-4"
            />

            {!selectedAssignment ? (
              <div className="flex h-[460px] w-full flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#0e1118] p-8 text-center sm:h-[490px]">
                <BookOpen className="h-9 w-9 text-slate-600" />
                <p className="mt-3 text-sm font-semibold text-slate-200">
                  No assignments published yet
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-400">
                  Publish an assignment using the form on the left to manage
                  tasks and review student submissions.
                </p>
              </div>
            ) : (() => {
              const isEditing = editingAssignmentId === selectedAssignment.id;
              const isSaving = busyKey === `edit-a-${selectedAssignment.id}`;
              const isDeleting = busyKey === `del-a-${selectedAssignment.id}`;

              if (isEditing) {
                return (
                  <form
                    key={selectedAssignment.id}
                    onSubmit={handleSaveAssignmentEdit}
                    className="flex h-[460px] w-full flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#0e1118] shadow-xl sm:h-[490px]"
                  >
                    <div className="shrink-0 border-b border-white/10 bg-[#0b0e14] px-5 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                            <Pencil className="h-3 w-3" />
                            Editing Published Assignment
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Submissions: {selectedAssignment.total_submissions}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleCancelEdit}
                          disabled={isSaving}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10 disabled:opacity-40"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Close</span>
                        </button>
                      </div>
                      <h3 className="mt-2 truncate text-sm font-bold text-white">
                        {selectedAssignment.title}
                      </h3>
                    </div>

                    <div className="perfionix-scrollbar min-h-0 flex-1 space-y-3.5 overflow-y-auto overflow-x-hidden px-5 py-4">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-300">
                            Target Batch / Cycle *
                          </label>
                          <select
                            required
                            value={editDraft.cycleId}
                            onChange={(e) =>
                              setEditDraft((prev) => ({
                                ...prev,
                                cycleId: e.target.value,
                              }))
                            }
                            className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-300 focus:outline-none"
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
                          <div className="flex items-center justify-between gap-2">
                            <label className="block text-xs font-medium text-slate-300">
                              Module *
                            </label>
                            <button
                              type="button"
                              onClick={() => setActiveTab("modules")}
                              className="text-[10px] font-semibold text-amber-300 hover:underline"
                            >
                              Manage Modules
                            </button>
                          </div>
                          <select
                            required
                            value={editDraft.moduleId}
                            onChange={(e) => {
                              const nextMod = modules.find(
                                (m) => m.id === e.target.value
                              );
                              setEditDraft((prev) => ({
                                ...prev,
                                moduleId: e.target.value,
                                moduleName: nextMod?.name || prev.moduleName,
                              }));
                            }}
                            className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-300 focus:outline-none"
                          >
                            {modules.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-300">
                          Assignment Title *
                        </label>
                        <input
                          required
                          minLength={3}
                          maxLength={160}
                          value={editDraft.title}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              title: e.target.value,
                            }))
                          }
                          placeholder="e.g. Week 2 — Feature Engineering Pipeline"
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-sm text-white focus:border-amber-300 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-300">
                          Instructions / Description *
                        </label>
                        <textarea
                          required
                          minLength={10}
                          rows={5}
                          value={editDraft.description}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              description: e.target.value,
                            }))
                          }
                          placeholder="Step-by-step deliverables, GitHub repo format, and evaluation rubric..."
                          className="perfionix-scrollbar mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-sm text-white focus:border-amber-300 focus:outline-none"
                        />
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-300">
                            Deadline (IST — DD/MM/YYYY · 12h AM/PM, optional)
                          </label>
                          <IstDateTimePicker
                            value={editDraft.deadline}
                            onChange={(nextDeadline) =>
                              setEditDraft((prev) => ({
                                ...prev,
                                deadline: nextDeadline,
                              }))
                            }
                            disabled={isSaving}
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-300">
                            Max Marks *
                          </label>
                          <input
                            required
                            type="number"
                            min={1}
                            max={1000}
                            value={editDraft.maxMarks}
                            onChange={(e) =>
                              setEditDraft((prev) => ({
                                ...prev,
                                maxMarks: e.target.value,
                              }))
                            }
                            className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-300 focus:outline-none"
                          />
                        </div>
                      </div>

                      <AssignmentAttachmentsManager
                        assignmentId={selectedAssignment.id}
                        attachments={selectedAssignment.attachments}
                        maxFileSizeBytes={maxAttachmentSizeBytes}
                        maxFileSizeMb={maxAttachmentSizeMb}
                        disabled={isSaving}
                        onAttachmentsChange={(updater) =>
                          setAssignments((prev) =>
                            prev.map((item) =>
                              item.id === selectedAssignment.id
                                ? {
                                    ...item,
                                    attachments: updater(item.attachments),
                                  }
                                : item
                            )
                          )
                        }
                        onPreview={setPreviewDocument}
                        onUploadStateChange={handleEditUploadStateChange}
                        onSyncNotice={(msg) => msg && setNotice(msg)}
                        onSyncError={(msg) => {
                          if (!msg) return;
                          setError(msg);
                          pushToast(
                            "error",
                            msg || "Failed to complete operation. Please try again."
                          );
                        }}
                        onMutated={() => {
                          setNotice("Assignment attachments updated successfully.");
                          pushToast(
                            "success",
                            "Assignment attachments updated successfully."
                          );
                          broadcastTrainingUpdate();
                          router.refresh();
                          void fetchOverview(true);
                        }}
                      />
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#0b0e14] px-5 py-3.5">
                      <span className="text-[11px] text-slate-400">
                        Updates sync automatically & preserve submissions.
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCancelEdit}
                          disabled={isSaving}
                          className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-40"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSaving || editUploadState.isUploading}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                        >
                          {isSaving || editUploadState.isUploading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Save className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {editUploadState.isUploading
                              ? "Uploading..."
                              : "Save Changes"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={selectedAssignment.id}
                  className="flex h-[460px] w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0e1118] shadow-xl sm:h-[490px]"
                >
                  <div className="shrink-0 border-b border-white/10 px-5 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                            {selectedAssignment.cycle_name}
                          </span>
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-slate-300">
                            {selectedAssignment.module_name}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Max: {selectedAssignment.max_marks} marks
                          </span>
                        </div>
                        <h3 className="mt-2 break-words text-base font-bold leading-snug text-white">
                          {selectedAssignment.title}
                        </h3>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(selectedAssignment)}
                          disabled={Boolean(busyKey)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/20 disabled:opacity-40"
                          title="Edit Assignment"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Edit Assignment</span>
                        </button>

                        <button
                          type="button"
                          disabled={isDeleting || Boolean(busyKey)}
                          onClick={() =>
                            setConfirmDeleteAssignment(selectedAssignment)
                          }
                          className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-2 text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                          title="Delete assignment"
                          aria-label="Delete Assignment"
                        >
                          {isDeleting ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="perfionix-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-4">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Instructions & Deliverables
                    </p>
                    <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-300 sm:text-sm">
                      {selectedAssignment.description}
                    </p>

                    {selectedAssignment.attachments.length > 0 ? (
                      <div className="mt-4 border-t border-white/10 pt-3.5">
                        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                          <Paperclip className="h-3.5 w-3.5" />
                          <span>
                            Attachments ({selectedAssignment.attachments.length})
                          </span>
                        </div>
                        <div className="perfionix-scrollbar max-h-36 space-y-2 overflow-y-auto pr-1">
                          {selectedAssignment.attachments.map((att) => (
                            <div
                              key={att.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-semibold text-white">
                                  {att.display_name}
                                </p>
                                <p className="truncate text-[10px] text-slate-400">
                                  {att.file_extension.toUpperCase()} ·{" "}
                                  {formatFileSize(att.file_size_bytes)}
                                  {att.description ? ` · ${att.description}` : ""}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setPreviewDocument(att)}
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

                    <p className="mt-4 text-[11px] text-slate-500">
                      Published:{" "}
                      {formatIsoToIstDdMmYyyy(selectedAssignment.published_at)}{" "}
                      {formatIsoToIst12HourTime(selectedAssignment.published_at)} IST
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0b0e14] px-5 py-3.5 text-[11px] text-slate-400">
                    <span>
                      Deadline:{" "}
                      {selectedAssignment.deadline
                        ? `${formatIsoToIstDdMmYyyy(selectedAssignment.deadline)}, ${formatIsoToIst12HourTime(selectedAssignment.deadline)} IST`
                        : "No deadline"}
                    </span>
                    <span>
                      Submissions:{" "}
                      <strong className="text-white">
                        {selectedAssignment.total_submissions}
                      </strong>{" "}
                      · Pending review:{" "}
                      <strong className="text-amber-300">
                        {selectedAssignment.pending_review_count}
                      </strong>{" "}
                      · Graded:{" "}
                      <strong className="text-emerald-300">
                        {selectedAssignment.graded_count}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      ) : null}

      {/* TAB 1B: MANAGE MODULES */}
      {!loading && activeTab === "modules" ? (
        <ModuleManagementSection
          modules={modules}
          onRefresh={() => fetchOverview(false)}
          onBroadcast={broadcastTrainingUpdate}
          onNotice={(msg) => setNotice(msg || null)}
          onError={(msg) => setError(msg || null)}
        />
      ) : null}

      {/* TAB 2: SUBMISSIONS & GRADING */}
      {/* TAB 3: CATEGORIZED STUDENT ASSIGNMENT SUBMISSIONS */}
      {!loading && activeTab === "submissions" ? (
        <AdminSubmissionsWorkspace
          externalCycleId={selectedCycleId || "ALL"}
          focusSubmissionId={focusSubmissionId}
          onClearFocusSubmission={() => setFocusSubmissionId(null)}
          onPreviewDocument={(doc) => setPreviewDocument(doc)}
          onEvaluationSaved={() => fetchOverview(true)}
        />
      ) : null}

      {/* TAB 3: STUDENTS DOUBTS */}
      {!loading && activeTab === "doubts" ? (
        <div className="space-y-5">
          {/* Section Header + Four Statistics Cards */}
          <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">Students Doubts</h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Categorized by unique student ID with real-time resolution tracking and
                  in-app student notifications.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDoubtSortOrder((prev) =>
                    prev === "OLDEST_FIRST" ? "NEWEST_FIRST" : "OLDEST_FIRST"
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#090a0f] px-3 py-2 text-xs font-semibold text-amber-200 hover:border-amber-400/50"
              >
                <ArrowUpDown className="h-3.5 w-3.5 text-amber-300" />
                <span>
                  Sort:{" "}
                  {doubtSortOrder === "OLDEST_FIRST"
                    ? "Oldest First"
                    : "Newest First"}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-[#090a0f] p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Total Doubts
                </p>
                <p className="mt-1 text-2xl font-bold text-white">
                  {String(doubtStats.total).padStart(2, "0")}
                </p>
              </div>
              <div className="rounded-xl border border-orange-400/25 bg-[#090a0f] p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-orange-300">
                  Pending
                </p>
                <p className="mt-1 text-2xl font-bold text-orange-400">
                  {String(doubtStats.pending).padStart(2, "0")}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-400/25 bg-[#090a0f] p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-300">
                  Resolved
                </p>
                <p className="mt-1 text-2xl font-bold text-emerald-400">
                  {String(doubtStats.resolved).padStart(2, "0")}
                </p>
              </div>
              <div className="rounded-xl border border-cyan-400/25 bg-[#090a0f] p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-cyan-300">
                  Students
                </p>
                <p className="mt-1 text-2xl font-bold text-cyan-300">
                  {String(doubtStats.studentsCount).padStart(2, "0")}
                </p>
              </div>
            </div>
          </div>

          {/* Student Selector + Batch, Module & Status Filters */}
          <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-5 space-y-4">
            <PaginatedStudentDropdown
              students={doubtStudentOptions}
              selectedStudentId={selectedDoubtStudentId}
              onSelect={(nextStudentId) => {
                setSelectedDoubtStudentId(nextStudentId);
              }}
              totalDoubtsCount={doubtStats.total}
              totalPendingCount={doubtStats.pending}
              totalResolvedCount={doubtStats.resolved}
            />

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-400">
                  Filter by Batch
                </label>
                <select
                  value={doubtBatchFilter}
                  onChange={(e) => {
                    setDoubtBatchFilter(e.target.value);
                  }}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white"
                >
                  <option value="ALL">All Batches</option>
                  {doubtBatchFilterOptions.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                  <option value="UNASSIGNED">Unassigned</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400">
                  Filter by Module
                </label>
                <select
                  value={doubtModuleFilter}
                  onChange={(e) => {
                    setDoubtModuleFilter(e.target.value);
                  }}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white"
                >
                  <option value="ALL">All Modules</option>
                  {doubtModuleFilterOptions.map((modName) => (
                    <option key={modName} value={modName}>
                      {modName}
                    </option>
                  ))}
                  <option value="General">General</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400">
                  Filter by Status
                </label>
                <select
                  value={doubtStatusFilter}
                  onChange={(e) => {
                    setDoubtStatusFilter(e.target.value as DoubtStatusFilter);
                  }}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white"
                >
                  <option value="ALL">All Doubts</option>
                  <option value="PENDING">Pending Only</option>
                  <option value="RESOLVED">Resolved Only</option>
                </select>
              </div>
            </div>
          </div>

          {/* Select Doubt History Dropdown + Single Fixed-Size Conversation Card */}
          {doubts.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-10 text-center text-sm text-slate-400">
              No student doubts submitted yet.
            </div>
          ) : filteredDoubts.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-10 text-center text-sm text-slate-400">
              No student doubts match your selected student or filters.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-5">
                <PaginatedDoubtHistoryDropdown
                  label="Select Doubt History"
                  doubts={adminDoubtHistoryItems}
                  selectedId={selectedAdminDoubt?.id ?? ""}
                  onSelect={setSelectedAdminDoubtId}
                  showStudentMeta={true}
                />
              </div>

              {selectedAdminDoubt
                ? (() => {
                    const d = selectedAdminDoubt;
                    const submittedDateLabel = formatIsoToIstDdMmYyyy(d.created_at);
                    const submittedTimeLabel = formatIsoToIst12HourTime(d.created_at);
                    const resolvedDateLabel = d.resolved_at
                      ? `${formatIsoToIstDdMmYyyy(d.resolved_at)}, ${formatIsoToIst12HourTime(d.resolved_at)} IST`
                      : null;
                    const enrollmentDisplay = d.enrollment_id || d.student_id;

                    return (
                      <div
                        key={d.id}
                        className="flex flex-col rounded-2xl border border-white/10 bg-[#0e1118] p-5 space-y-4"
                      >
                        {/* Fixed Card Header */}
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-white">
                                {d.student_name}
                              </span>
                              <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
                                ID: {enrollmentDisplay}
                              </span>
                              <span className="rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-slate-200">
                                {d.cycle_name}
                              </span>
                              <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                                {d.module_name || d.assignment_title || "General"}
                              </span>
                            </div>
                            <h3 className="mt-1.5 text-base font-bold text-white break-words">
                              {d.title}
                            </h3>
                            <p className="mt-1 text-[11px] text-slate-400">
                              Submitted: {submittedDateLabel}, {submittedTimeLabel} IST ·{" "}
                              {d.student_email}
                            </p>
                            {d.status === "RESOLVED" && resolvedDateLabel ? (
                              <p className="mt-0.5 text-[11px] text-emerald-300">
                                Resolved on {resolvedDateLabel}
                                {d.resolved_by ? ` · By ${d.resolved_by}` : ""}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {d.has_screenshot && d.screenshot_api_url ? (
                              <button
                                type="button"
                                onClick={() => setPreviewImageUrl(d.screenshot_api_url)}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#090a0f] px-2.5 py-1 text-xs font-medium text-amber-300 hover:border-amber-300/40"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>View Attachment</span>
                              </button>
                            ) : null}
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                d.status === "RESOLVED"
                                  ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                                  : "border-orange-400/40 bg-orange-500/15 text-orange-300"
                              }`}
                            >
                              {d.status === "RESOLVED" ? "Resolved" : "Pending"}
                            </span>
                          </div>
                        </div>

                        {/* Internally Scrollable Fixed-Height Conversation History */}
                        <div className="perfionix-scrollbar h-[250px] space-y-3 overflow-y-auto overflow-x-hidden pr-1">
                          <p className="whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-[#090a0f] p-3.5 text-xs leading-relaxed text-slate-300">
                            {d.description}
                          </p>

                          {d.replies.length > 0 ? (
                            <div className="space-y-2 border-l-2 border-cyan-400/30 pl-3">
                              {d.replies.map((r) => (
                                <div
                                  key={r.id}
                                  className="rounded-xl bg-white/[0.03] p-3 text-xs"
                                >
                                  <p className="font-semibold text-cyan-300">
                                    {r.author_name} ·{" "}
                                    <span className="text-[10px] font-normal text-slate-500">
                                      {formatIsoToIstDdMmYyyy(r.created_at)},{" "}
                                      {formatIsoToIst12HourTime(r.created_at)} IST
                                    </span>
                                  </p>
                                  <p className="mt-1 whitespace-pre-wrap break-words text-slate-200">
                                    {r.message}
                                  </p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[11px] text-slate-500">
                              No replies yet. Write a response below to help the student.
                            </p>
                          )}
                        </div>

                        {/* Fixed Action Footer with Fixed-Size Multiline Reply Editor */}
                        <div className="space-y-3 border-t border-white/10 pt-3">
                          <div>
                            <textarea
                              value={replyDrafts[d.id] || ""}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({
                                  ...prev,
                                  [d.id]: e.target.value,
                                }))
                              }
                              maxLength={3000}
                              placeholder="Write mentor explanation or fix (line breaks and paragraphs preserved)..."
                              className="perfionix-scrollbar h-[108px] w-full resize-none overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-xs leading-relaxed text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                            />
                            <p className="mt-1 text-[10px] text-slate-500">
                              {(replyDrafts[d.id] || "").length} / 3000 characters
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={
                                busyKey === `doubt-${d.id}` ||
                                !(replyDrafts[d.id] || "").trim()
                              }
                              onClick={() => void handleDoubtReply(d.id)}
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-400/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/25 disabled:opacity-40"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>Send Reply</span>
                            </button>

                            {d.status === "RESOLVED" ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Resolved</span>
                                </span>
                                <button
                                  type="button"
                                  disabled={busyKey === `doubt-${d.id}`}
                                  onClick={() => void handleDoubtReply(d.id, "PENDING")}
                                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-400/20 disabled:opacity-40"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  <span>Reopen Doubt</span>
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={busyKey === `doubt-${d.id}`}
                                onClick={() => setConfirmResolveDoubt(d)}
                                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-40"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Mark as Resolved</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()
                : null}
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 4: SCHEDULE MEETING & SCHEDULED MEETINGS HISTORY (IST) */}
      {!loading && activeTab === "meetings" ? (
        <div className="space-y-6">
          <form
            ref={meetingFormRef}
            onSubmit={handleSubmitMeeting}
            className="space-y-4 rounded-2xl border border-white/10 bg-[#0e1118] p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <CalendarClock className="h-4 w-4 text-amber-300" />
                <span>
                  {editingMeetingId ? "Edit Meeting" : "Schedule Meeting"}
                </span>
              </div>
              {editingMeetingId ? (
                <span className="rounded-full border border-amber-400/35 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                  Editing Existing Meeting
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">
                  All dates & times in Indian Standard Time (IST)
                </span>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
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
                  Module (Optional)
                </label>
                <select
                  value={mModuleId}
                  onChange={(e) => setMModuleId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white"
                >
                  <option value="">General / All Modules</option>
                  {modules.map((mod) => (
                    <option key={mod.id} value={mod.id}>
                      {mod.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Meeting Title *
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
              <textarea
                required
                value={mTopic}
                onChange={(e) => setMTopic(e.target.value)}
                placeholder="Enter structured meeting agenda items, key topics, and prerequisites (line breaks supported)..."
                className="perfionix-scrollbar mt-1 h-[136px] w-full resize-none overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm leading-relaxed text-white placeholder-slate-500 focus:border-amber-400/50 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Fixed-height scrollable editor ({mTopic.length} / 4000 characters).
                Line breaks are preserved on meeting cards.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Date (IST · DD/MM/YYYY) *
                </label>
                <IstDatePicker
                  value={mDateIst}
                  onChange={setMDateIst}
                  allowPast={Boolean(editingMeetingId)}
                  clearable={false}
                  disabled={
                    busyKey === "create-meeting" || busyKey === "save-meeting"
                  }
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Start Time (IST) *
                </label>
                <IstTimePicker
                  value={mStartIst}
                  onChange={setMStartIst}
                  disabled={
                    busyKey === "create-meeting" || busyKey === "save-meeting"
                  }
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  End Time (IST) *
                </label>
                <IstTimePicker
                  value={mEndIst}
                  onChange={setMEndIst}
                  disabled={
                    busyKey === "create-meeting" || busyKey === "save-meeting"
                  }
                />
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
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
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={
                  busyKey === "create-meeting" || busyKey === "save-meeting"
                }
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50 sm:flex-none sm:min-w-[210px]"
              >
                {busyKey === "create-meeting" || busyKey === "save-meeting" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : editingMeetingId ? (
                  <Save className="h-4 w-4" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                <span>
                  {editingMeetingId ? "Save Changes" : "Schedule Meeting"}
                </span>
              </button>

              {editingMeetingId ? (
                <button
                  type="button"
                  disabled={busyKey === "save-meeting"}
                  onClick={resetMeetingForm}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-40"
                >
                  <X className="h-4 w-4" />
                  <span>Cancel</span>
                </button>
              ) : null}
            </div>
          </form>

          {/* DEDICATED SCHEDULED MEETINGS HISTORY & MANAGEMENT */}
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0e1118] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">
                  Scheduled Meetings
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Upcoming meetings shown chronologically first; ended, completed,
                  and cancelled meetings appear most recent first.
                </p>
              </div>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-slate-300">
                {meetings.length} total
              </span>
            </div>

            {/* Search bar */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={meetingSearch}
                onChange={(e) => {
                  setMeetingSearch(e.target.value);
                  setMeetingPage(1);
                }}
                placeholder="Search by meeting title, agenda, batch, or module..."
                className="w-full rounded-xl border border-white/10 bg-[#090a0f] py-2 pl-9 pr-9 text-sm text-white placeholder-slate-500 focus:border-amber-400/50 focus:outline-none"
              />
              {meetingSearch ? (
                <button
                  type="button"
                  onClick={() => {
                    setMeetingSearch("");
                    setMeetingPage(1);
                  }}
                  aria-label="Clear meeting search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            {/* Status Filter Pills */}
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { key: "ALL", label: "All Meetings" },
                  { key: "UPCOMING", label: "Upcoming" },
                  { key: "IN_PROGRESS", label: "In Progress" },
                  { key: "COMPLETED", label: "Completed" },
                  { key: "ENDED", label: "Ended" },
                  { key: "CANCELLED", label: "Cancelled" },
                ] as const
              ).map((f) => {
                const active = meetingFilter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => {
                      setMeetingFilter(f.key);
                      setMeetingPage(1);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                        : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]"
                    }`}
                  >
                    <span>{f.label}</span>
                    <span className="rounded-full bg-black/40 px-1.5 py-0.5 text-[10px]">
                      {meetingCountsByStatus[f.key]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Meetings List (5 per page) */}
            {meetings.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#090a0f]/75 p-10 text-center text-sm text-slate-400">
                No meetings scheduled yet.
              </div>
            ) : filteredMeetings.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#090a0f]/75 p-10 text-center text-sm text-slate-400">
                No meetings match your current filter or search query.
              </div>
            ) : (
              <div className="space-y-3">
                {pagedMeetings.map((m) => {
                  const statusStyle =
                    m.status === "IN_PROGRESS"
                      ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                      : m.status === "UPCOMING"
                        ? "border-cyan-400/40 bg-cyan-400/15 text-cyan-200"
                        : m.status === "COMPLETED"
                          ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
                          : m.status === "CANCELLED"
                            ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                            : "border-amber-400/35 bg-amber-400/10 text-amber-200";
                  const statusLabel =
                    m.status === "IN_PROGRESS"
                      ? "In Progress"
                      : m.status === "UPCOMING"
                        ? "Upcoming"
                        : m.status === "COMPLETED"
                          ? "Completed"
                          : m.status === "CANCELLED"
                            ? "Cancelled"
                            : "Ended";

                  return (
                    <div
                      key={m.id}
                      className={`rounded-2xl border p-4 sm:p-5 transition ${
                        editingMeetingId === m.id
                          ? "border-amber-400/50 bg-[#090a0f]"
                          : "border-white/10 bg-[#090a0f]/75"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusStyle}`}
                            >
                              {statusLabel}
                            </span>
                            <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                              {m.cycle_name}
                            </span>
                            {m.module_name ? (
                              <span className="rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
                                {m.module_name}
                              </span>
                            ) : null}
                            <span className="text-xs font-medium text-amber-300">
                              {m.date_label_ist} ({m.day_name_ist}) ·{" "}
                              {m.start_time_ist} – {m.end_time_ist} IST
                            </span>
                          </div>

                          <h3 className="text-base font-bold text-white break-words">
                            {m.title}
                          </h3>

                          <div className="perfionix-scrollbar max-h-24 overflow-y-auto overflow-x-hidden rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs leading-relaxed text-slate-300 whitespace-pre-wrap break-words">
                            {m.topic}
                          </div>

                          <p className="text-[11px] text-slate-400">
                            Instructor: {m.instructor_name}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {!m.is_cancelled ? (
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => handleStartEditMeeting(m)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/10 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/20 disabled:opacity-40"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit Meeting</span>
                            </button>
                          ) : null}

                          {!m.is_completed && !m.is_cancelled ? (
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => void handleMarkMeetingCompleted(m)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40"
                            >
                              {busyKey === `complete-m-${m.id}` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              <span>Mark as Completed</span>
                            </button>
                          ) : null}

                          {!m.is_cancelled && !m.is_completed ? (
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => setConfirmCancelMeeting(m)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-950/30 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>Cancel</span>
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                        <a
                          href={m.meeting_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-full items-center gap-1.5 truncate text-xs font-medium text-cyan-300 hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{m.meeting_link}</span>
                        </a>
                      </div>
                    </div>
                  );
                })}

                {/* Pagination bar (5 meetings per page) */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs">
                  <span className="text-slate-400">
                    Showing {(safeMeetingPage - 1) * MEETINGS_PAGE_SIZE + 1}–
                    {Math.min(
                      safeMeetingPage * MEETINGS_PAGE_SIZE,
                      filteredMeetings.length
                    )}{" "}
                    of {filteredMeetings.length} meetings
                  </span>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeMeetingPage <= 1}
                      onClick={() =>
                        setMeetingPage((p) => Math.max(1, p - 1))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Previous</span>
                    </button>

                    {meetingPaginationNumbers.map((entry, idx) =>
                      entry === "ellipsis" ? (
                        <span
                          key={`m-ellipsis-${idx}`}
                          className="px-1.5 text-slate-500"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={entry}
                          type="button"
                          onClick={() => setMeetingPage(entry)}
                          className={`min-w-[30px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                            entry === safeMeetingPage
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
                      disabled={safeMeetingPage >= totalMeetingPages}
                      onClick={() =>
                        setMeetingPage((p) =>
                          Math.min(totalMeetingPages, p + 1)
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}

      <DocumentPreviewModal
        documentItem={previewDocument}
        onClose={() => setPreviewDocument(null)}
      />

      {toasts.length > 0 ? (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className={`flex items-start justify-between gap-2.5 rounded-xl border px-3.5 py-3 text-xs font-medium shadow-2xl backdrop-blur-md ${
                t.type === "success"
                  ? "border-emerald-400/40 bg-[#0b1814]/95 text-emerald-100"
                  : "border-rose-400/40 bg-[#1a0b10]/95 text-rose-100"
              }`}
            >
              <div className="flex items-start gap-2">
                {t.type === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                )}
                <span>{t.message}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
                className="shrink-0 rounded-md p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {confirmDeleteAssignment ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete Assignment Confirmation"
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-rose-500/30 bg-[#0e1118] shadow-2xl">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/15 text-rose-300">
                  <Trash2 className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white">
                    Delete Assignment?
                  </h3>
                  <p className="truncate text-[11px] text-slate-400">
                    {confirmDeleteAssignment.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busyKey === `del-a-${confirmDeleteAssignment.id}`}
                onClick={() => setConfirmDeleteAssignment(null)}
                aria-label="Close delete confirmation"
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="perfionix-scrollbar min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-3">
              <p className="text-xs leading-relaxed text-slate-300">
                Are you sure you want to delete this assignment? This action will
                remove the assignment from the student dashboard.
              </p>

              {confirmDeleteAssignment.total_submissions > 0 ? (
                <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-[11px] text-amber-200">
                  <strong>{confirmDeleteAssignment.total_submissions}</strong>{" "}
                  student submission(s) already exist. This assignment will be
                  safely archived so student submission history and grades remain
                  preserved.
                </div>
              ) : null}
            </div>

            <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-white/10 px-5 py-3.5">
              <button
                type="button"
                disabled={busyKey === `del-a-${confirmDeleteAssignment.id}`}
                onClick={() => setConfirmDeleteAssignment(null)}
                className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyKey === `del-a-${confirmDeleteAssignment.id}`}
                onClick={() => void handleConfirmDeleteAssignment()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
              >
                {busyKey === `del-a-${confirmDeleteAssignment.id}` ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Delete Assignment</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmCancelMeeting ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cancel Meeting Confirmation"
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-rose-500/30 bg-[#0e1118] shadow-2xl">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/15 text-rose-300">
                  <Ban className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white">
                    Cancel Scheduled Meeting?
                  </h3>
                  <p className="truncate text-[11px] text-slate-400">
                    {confirmCancelMeeting.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busyKey === `cancel-m-${confirmCancelMeeting.id}`}
                onClick={() => setConfirmCancelMeeting(null)}
                aria-label="Close cancel confirmation"
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="perfionix-scrollbar min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <p className="text-xs leading-relaxed text-slate-300">
                Cancelling this meeting removes it from active student schedules and
                notifies enrolled students while preserving the meeting record in
                Scheduled Meetings history.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-white/10 px-5 py-3.5">
              <button
                type="button"
                disabled={busyKey === `cancel-m-${confirmCancelMeeting.id}`}
                onClick={() => setConfirmCancelMeeting(null)}
                className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-40"
              >
                Keep Meeting
              </button>
              <button
                type="button"
                disabled={busyKey === `cancel-m-${confirmCancelMeeting.id}`}
                onClick={() => void handleConfirmCancelMeeting()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
              >
                {busyKey === `cancel-m-${confirmCancelMeeting.id}` ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Ban className="h-3.5 w-3.5" />
                )}
                <span>Cancel Meeting</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmResolveDoubt ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mark Doubt Resolved Confirmation"
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-emerald-500/30 bg-[#0e1118] shadow-2xl">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white">
                    Mark Doubt as Resolved?
                  </h3>
                  <p className="truncate text-[11px] text-slate-400">
                    {confirmResolveDoubt.student_name} · {confirmResolveDoubt.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busyKey === `doubt-${confirmResolveDoubt.id}`}
                onClick={() => setConfirmResolveDoubt(null)}
                aria-label="Close resolve confirmation"
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="perfionix-scrollbar min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <p className="text-xs leading-relaxed text-slate-300">
                Confirming will mark this doubt as <strong>RESOLVED</strong>, record
                the resolution timestamp and admin, notify the student, and preserve
                all replies and history. You can reopen it later if needed.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-white/10 px-5 py-3.5">
              <button
                type="button"
                disabled={busyKey === `doubt-${confirmResolveDoubt.id}`}
                onClick={() => setConfirmResolveDoubt(null)}
                className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyKey === `doubt-${confirmResolveDoubt.id}`}
                onClick={() => void handleDoubtReply(confirmResolveDoubt.id, "RESOLVED")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {busyKey === `doubt-${confirmResolveDoubt.id}` ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                <span>Mark as Resolved</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {previewImageUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="relative my-auto max-h-[calc(100dvh-2rem)] max-w-3xl overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] p-4">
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
