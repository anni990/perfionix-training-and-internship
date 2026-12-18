import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { deleteAssignmentDocument } from "@/lib/cloudinary";
import {
  formatIstDateDdMmYyyy,
  formatIstDateLabel,
  formatTimeDisplayIst,
  normalizeTime24Ist,
  TRAINING_MODULES,
} from "@/lib/student-portal";

export const DEFAULT_MODULE_SEEDS: Array<{
  name: string;
  description: string;
  details: string;
}> = [
  {
    name: TRAINING_MODULES[0],
    description:
      "Core Python programming, NumPy, Pandas, and data manipulation essentials.",
    details:
      "Covers clean Python syntax, vectorization, tabular data wrangling, and exploratory analysis.",
  },
  {
    name: TRAINING_MODULES[1],
    description:
      "Supervised and unsupervised learning pipelines, feature engineering, and model evaluation.",
    details:
      "Scikit-learn workflows, cross-validation, regression, classification, and hyperparameter tuning.",
  },
  {
    name: TRAINING_MODULES[2],
    description:
      "Neural networks, backpropagation, CNNs, and PyTorch model training workflows.",
    details:
      "Optimization techniques, regularization, GPU training loops, and computer vision foundations.",
  },
  {
    name: TRAINING_MODULES[3],
    description:
      "Text preprocessing, embeddings, attention mechanisms, and transformer models.",
    details:
      "Tokenization, semantic search, sequence modeling, and text classification systems.",
  },
  {
    name: TRAINING_MODULES[4],
    description:
      "Large Language Models, prompt engineering, RAG architectures, and AI agent workflows.",
    details:
      "Building grounded LLM applications with embeddings, vector retrieval, and evaluation.",
  },
  {
    name: TRAINING_MODULES[5],
    description:
      "End-to-end production AI deployment, experiment tracking, APIs, and monitoring.",
    details:
      "Containerization, CI/CD, inference APIs, and production capstone engineering.",
  },
];

export async function ensureDefaultTrainingModules(): Promise<void> {
  const count = await prisma.trainingModule.count();
  if (count > 0) return;

  for (let i = 0; i < DEFAULT_MODULE_SEEDS.length; i += 1) {
    const seed = DEFAULT_MODULE_SEEDS[i];
    await prisma.trainingModule
      .upsert({
        where: { name: seed.name },
        update: {},
        create: {
          name: seed.name,
          description: seed.description,
          details: seed.details,
          sort_order: i,
        },
      })
      .catch(() => {});
  }
}

export async function listDynamicTrainingModules() {
  await ensureDefaultTrainingModules();

  const modules = await prisma.trainingModule.findMany({
    orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
    include: {
      assignments: {
        select: {
          id: true,
          _count: {
            select: { submissions: true },
          },
        },
      },
    },
  });

  // Also check doubts/legacy name matches for accurate delete guard
  const doubtsByModule = await prisma.mentorDoubt.groupBy({
    by: ["module_name"],
    _count: { _all: true },
  });
  const doubtMap = new Map<string, number>();
  for (const row of doubtsByModule) {
    if (row.module_name) {
      doubtMap.set(row.module_name.trim().toLowerCase(), row._count._all);
    }
  }

  return modules.map((mod) => {
    const assignmentsCount = mod.assignments.length;
    const submissionsCount = mod.assignments.reduce(
      (sum, a) => sum + a._count.submissions,
      0
    );
    const doubtsCount = doubtMap.get(mod.name.trim().toLowerCase()) ?? 0;

    return {
      id: mod.id,
      name: mod.name,
      description: mod.description,
      details: mod.details,
      sort_order: mod.sort_order,
      assignments_count: assignmentsCount,
      submissions_count: submissionsCount,
      doubts_count: doubtsCount,
      created_at: mod.created_at.toISOString(),
      updated_at: mod.updated_at.toISOString(),
    };
  });
}

export function serializeAttachment(
  att: {
    id: string;
    assignment_id: string | null;
    display_name: string;
    description: string;
    original_filename: string;
    file_extension: string;
    mime_type: string;
    file_size_bytes: number;
    sort_order: number;
    created_at: Date;
    updated_at: Date;
  }
) {
  const versionParam = encodeURIComponent(String(att.updated_at.getTime()));
  return {
    id: att.id,
    assignment_id: att.assignment_id,
    display_name: att.display_name,
    description: att.description,
    original_filename: att.original_filename,
    file_extension: att.file_extension,
    mime_type: att.mime_type,
    file_size_bytes: att.file_size_bytes,
    sort_order: att.sort_order,
    preview_url: `/api/training/attachments/${att.id}?v=${versionParam}`,
    download_url: `/api/training/attachments/${att.id}?download=1&v=${versionParam}`,
    created_at: att.created_at.toISOString(),
    updated_at: att.updated_at.toISOString(),
  };
}

export class AttachmentLinkError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "AttachmentLinkError";
    this.status = status;
  }
}

/**
 * Shared atomic attachment linking helper reused by BOTH Publish Assignment (POST)
 * and Save Changes (PATCH) so attachment persistence is consistent across both workflows.
 */
export async function attachDocumentsToAssignment(
  tx: Prisma.TransactionClient,
  assignmentId: string,
  rawAttachmentIds: string[]
): Promise<void> {
  const uniqueIds = Array.from(
    new Set(rawAttachmentIds.map((x) => x.trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return;

  const validRows = await tx.assignmentAttachment.findMany({
    where: {
      id: { in: uniqueIds },
      OR: [{ assignment_id: null }, { assignment_id: assignmentId }],
    },
    select: { id: true },
  });

  if (validRows.length !== uniqueIds.length) {
    throw new AttachmentLinkError(
      "One or more uploaded attachments could not be verified. Please retry uploading.",
      400
    );
  }

  for (let idx = 0; idx < uniqueIds.length; idx += 1) {
    await tx.assignmentAttachment.update({
      where: { id: uniqueIds[idx] },
      data: {
        assignment_id: assignmentId,
        sort_order: idx,
      },
    });
  }
}

export function serializeAdminAssignment(a: {
  id: string;
  cycle_id: string | null;
  module_id: string | null;
  title: string;
  description: string;
  module_name: string;
  published_at: Date;
  deadline: Date | null;
  max_marks: number;
  is_published: boolean;
  is_archived: boolean;
  cycle: { name: string } | null;
  submissions?: Array<{ id: string; status: string }>;
  attachments: Array<Parameters<typeof serializeAttachment>[0]>;
}) {
  const subs = a.submissions ?? [];
  return {
    id: a.id,
    cycle_id: a.cycle_id,
    cycle_name: a.cycle?.name ?? "All Batches (Global)",
    module_id: a.module_id,
    title: a.title,
    description: a.description,
    module_name: a.module_name,
    published_at: a.published_at.toISOString(),
    deadline: a.deadline?.toISOString() ?? null,
    max_marks: a.max_marks,
    is_published: a.is_published,
    is_archived: a.is_archived,
    total_submissions: subs.length,
    pending_review_count: subs.filter((s) => s.status === "PENDING_REVIEW").length,
    graded_count: subs.filter((s) => s.status === "GRADED").length,
    attachments: a.attachments.map(serializeAttachment),
  };
}

export function revalidateTrainingPaths(): void {
  for (const p of ["/admin/training", "/student/dashboard"]) {
    try {
      revalidatePath(p);
    } catch {
      // Ignore outside request context
    }
  }
}

export async function cleanupOrphanedAssignmentAttachments(
  maxAgeHours = 24
): Promise<number> {
  const cutoff = new Date(Date.now() - maxAgeHours * 60 * 60 * 1000);
  const stale = await prisma.assignmentAttachment.findMany({
    where: {
      assignment_id: null,
      created_at: { lt: cutoff },
    },
    take: 25,
    select: {
      id: true,
      storage_url: true,
      cloudinary_public_id: true,
    },
  });

  for (const item of stale) {
    await deleteAssignmentDocument(item.storage_url, item.cloudinary_public_id);
  }

  const filteredStale = stale;
  if (filteredStale.length > 0) {
    await prisma.assignmentAttachment.deleteMany({
      where: { id: { in: filteredStale.map((s) => s.id) } },
    });
  }

  return filteredStale.length;
}

export type MeetingStatus =
  | "UPCOMING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "ENDED"
  | "CANCELLED";

export function computeMeetingStatus(
  m: {
    starts_at: Date;
    ends_at: Date;
    is_completed: boolean;
    is_cancelled: boolean;
    is_active: boolean;
  },
  now = new Date()
): MeetingStatus {
  if (m.is_cancelled || !m.is_active) {
    return "CANCELLED";
  }
  if (m.is_completed) {
    return "COMPLETED";
  }
  if (now.getTime() < m.starts_at.getTime()) {
    return "UPCOMING";
  }
  if (now.getTime() <= m.ends_at.getTime()) {
    return "IN_PROGRESS";
  }
  return "ENDED";
}

export function serializeMeeting(
  m: {
    id: string;
    cycle_id: string | null;
    module_id: string | null;
    module_name: string;
    title: string;
    topic: string;
    meeting_date_ist: string;
    start_time_ist: string;
    end_time_ist: string;
    starts_at: Date;
    ends_at: Date;
    meeting_link: string;
    instructor_name: string;
    is_active: boolean;
    is_completed: boolean;
    completed_at: Date | null;
    is_cancelled: boolean;
    cancelled_at: Date | null;
    created_at?: Date;
    updated_at?: Date;
    cycle?: { name: string } | null;
    module?: { id: string; name: string } | null;
  },
  now = new Date()
) {
  const { dateLabel, dayName } = formatIstDateLabel(m.meeting_date_ist);
  const status = computeMeetingStatus(m, now);
  return {
    id: m.id,
    cycle_id: m.cycle_id,
    cycle_name: m.cycle?.name ?? "All Batches (Global)",
    module_id: m.module_id,
    module_name: (m.module?.name ?? m.module_name) || "",
    title: m.title,
    topic: m.topic,
    meeting_date_ist: m.meeting_date_ist,
    date_label_ist: formatIstDateDdMmYyyy(m.meeting_date_ist),
    date_long_label_ist: dateLabel,
    day_name_ist: dayName,
    start_time_ist: formatTimeDisplayIst(m.start_time_ist),
    end_time_ist: formatTimeDisplayIst(m.end_time_ist),
    start_time_24: normalizeTime24Ist(m.start_time_ist),
    end_time_24: normalizeTime24Ist(m.end_time_ist),
    starts_at: m.starts_at.toISOString(),
    ends_at: m.ends_at.toISOString(),
    meeting_link: m.meeting_link,
    instructor_name: m.instructor_name,
    is_active: m.is_active,
    is_completed: m.is_completed,
    completed_at: m.completed_at?.toISOString() ?? null,
    is_cancelled: m.is_cancelled,
    cancelled_at: m.cancelled_at?.toISOString() ?? null,
    status,
    is_upcoming: status === "UPCOMING" || status === "IN_PROGRESS",
  };
}

export function sortMeetingsForAdmin<
  T extends { status: MeetingStatus; starts_at: string; id: string },
>(items: T[]): T[] {
  const upcomingGroup: T[] = [];
  const pastGroup: T[] = [];

  for (const item of items) {
    if (item.status === "UPCOMING" || item.status === "IN_PROGRESS") {
      upcomingGroup.push(item);
    } else {
      pastGroup.push(item);
    }
  }

  // Upcoming & in-progress in chronological order (soonest first)
  upcomingGroup.sort((a, b) => {
    const diff = new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime();
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });

  // Completed, ended, cancelled with most recent first
  pastGroup.sort((a, b) => {
    const diff = new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime();
    return diff !== 0 ? diff : b.id.localeCompare(a.id);
  });

  return [...upcomingGroup, ...pastGroup];
}
