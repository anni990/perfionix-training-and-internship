import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { db, type Transaction } from "@/lib/db";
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
  const count = await db.trainingModule.count();
  if (count > 0) return;

  for (let i = 0; i < DEFAULT_MODULE_SEEDS.length; i += 1) {
    const seed = DEFAULT_MODULE_SEEDS[i];
    await db.trainingModule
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

export interface ModuleSubtopicResource {
  id: string;
  name: string;
  resource_title: string | null;
  pdf_url: string | null;
  pdf_public_id: string | null;
  pdf_filename: string | null;
  pdf_size_bytes: number | null;
  external_url: string | null;
}

export interface ModuleReferenceResource {
  id: string;
  type: "PDF" | "LINK";
  title: string;
  pdf_url: string | null;
  pdf_public_id: string | null;
  pdf_filename: string | null;
  pdf_size_bytes: number | null;
  external_url: string | null;
  created_at: string;
}

export interface ModulePracticeQuestion {
  id: string;
  question: string;
  hint: string | null;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  created_at: string;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeModuleSubtopics(raw: unknown): ModuleSubtopicResource[] {
  if (!Array.isArray(raw)) return [];
  const out: ModuleSubtopicResource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name ?? "").trim();
    if (!name) continue;
    out.push({
      id: String(obj.id ?? "").trim() || `sub_${crypto.randomUUID().slice(0, 12)}`,
      name: name.slice(0, 140),
      resource_title: obj.resource_title
        ? String(obj.resource_title).trim().slice(0, 160) || null
        : null,
      pdf_url: obj.pdf_url ? String(obj.pdf_url).trim() || null : null,
      pdf_public_id: obj.pdf_public_id
        ? String(obj.pdf_public_id).trim() || null
        : null,
      pdf_filename: obj.pdf_filename
        ? String(obj.pdf_filename).trim().slice(0, 180) || null
        : null,
      pdf_size_bytes:
        typeof obj.pdf_size_bytes === "number" && Number.isFinite(obj.pdf_size_bytes)
          ? Math.max(0, Math.round(obj.pdf_size_bytes))
          : null,
      external_url: obj.external_url
        ? String(obj.external_url).trim() || null
        : null,
    });
  }
  return out;
}

export function validateModuleSubtopics(
  raw: unknown
): { ok: true; items: ModuleSubtopicResource[] } | { ok: false; error: string } {
  if (raw === undefined) return { ok: true, items: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Subtopics payload must be an array." };
  }
  const items: ModuleSubtopicResource[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") {
      return { ok: false, error: `Subtopic #${i + 1} is invalid.` };
    }
    const obj = item as Record<string, unknown>;
    const name = String(obj.name ?? "").trim();
    if (name.length < 2 || name.length > 140) {
      return {
        ok: false,
        error: `Subtopic #${i + 1} name must be between 2 and 140 characters.`,
      };
    }
    const externalUrl = String(obj.external_url ?? "").trim();
    if (externalUrl && !isValidHttpUrl(externalUrl)) {
      return {
        ok: false,
        error: `Subtopic "${name}" has an invalid external URL (must start with http:// or https://).`,
      };
    }
    items.push({
      id: String(obj.id ?? "").trim() || `sub_${crypto.randomUUID().slice(0, 12)}`,
      name,
      resource_title: String(obj.resource_title ?? "").trim().slice(0, 160) || null,
      pdf_url: String(obj.pdf_url ?? "").trim() || null,
      pdf_public_id: String(obj.pdf_public_id ?? "").trim() || null,
      pdf_filename: String(obj.pdf_filename ?? "").trim().slice(0, 180) || null,
      pdf_size_bytes:
        typeof obj.pdf_size_bytes === "number" && Number.isFinite(obj.pdf_size_bytes)
          ? Math.max(0, Math.round(obj.pdf_size_bytes))
          : null,
      external_url: externalUrl || null,
    });
  }
  return { ok: true, items };
}

export function normalizeModuleReferenceMaterials(
  raw: unknown
): ModuleReferenceResource[] {
  if (!Array.isArray(raw)) return [];
  const out: ModuleReferenceResource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const title = String(obj.title ?? "").trim();
    if (!title) continue;
    const type = obj.type === "LINK" ? "LINK" : "PDF";
    out.push({
      id: String(obj.id ?? "").trim() || `ref_${crypto.randomUUID().slice(0, 12)}`,
      type,
      title: title.slice(0, 160),
      pdf_url: obj.pdf_url ? String(obj.pdf_url).trim() || null : null,
      pdf_public_id: obj.pdf_public_id
        ? String(obj.pdf_public_id).trim() || null
        : null,
      pdf_filename: obj.pdf_filename
        ? String(obj.pdf_filename).trim().slice(0, 180) || null
        : null,
      pdf_size_bytes:
        typeof obj.pdf_size_bytes === "number" && Number.isFinite(obj.pdf_size_bytes)
          ? Math.max(0, Math.round(obj.pdf_size_bytes))
          : null,
      external_url: obj.external_url
        ? String(obj.external_url).trim() || null
        : null,
      created_at:
        typeof obj.created_at === "string" && obj.created_at
          ? obj.created_at
          : new Date().toISOString(),
    });
  }
  return out;
}

export function validateModuleReferenceMaterials(
  raw: unknown
): { ok: true; items: ModuleReferenceResource[] } | { ok: false; error: string } {
  if (raw === undefined) return { ok: true, items: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Reference materials payload must be an array." };
  }
  const items: ModuleReferenceResource[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") {
      return { ok: false, error: `Reference material #${i + 1} is invalid.` };
    }
    const obj = item as Record<string, unknown>;
    const type = obj.type === "LINK" ? "LINK" : obj.type === "PDF" ? "PDF" : null;
    if (!type) {
      return {
        ok: false,
        error: `Reference material #${i + 1} must have type PDF or LINK.`,
      };
    }
    const title = String(obj.title ?? "").trim();
    if (title.length < 1 || title.length > 160) {
      return {
        ok: false,
        error: `Reference material #${i + 1} title must be between 1 and 160 characters.`,
      };
    }
    const pdfUrl = String(obj.pdf_url ?? "").trim() || null;
    const externalUrl = String(obj.external_url ?? "").trim() || null;
    if (type === "PDF" && !pdfUrl) {
      return {
        ok: false,
        error: `Reference PDF "${title}" is missing an uploaded PDF file.`,
      };
    }
    if (type === "LINK") {
      if (!externalUrl || !isValidHttpUrl(externalUrl)) {
        return {
          ok: false,
          error: `Reference link "${title}" must have a valid http:// or https:// URL.`,
        };
      }
    }
    items.push({
      id: String(obj.id ?? "").trim() || `ref_${crypto.randomUUID().slice(0, 12)}`,
      type,
      title,
      pdf_url: type === "PDF" ? pdfUrl : null,
      pdf_public_id:
        type === "PDF" ? String(obj.pdf_public_id ?? "").trim() || null : null,
      pdf_filename:
        type === "PDF"
          ? String(obj.pdf_filename ?? "").trim().slice(0, 180) || null
          : null,
      pdf_size_bytes:
        type === "PDF" &&
        typeof obj.pdf_size_bytes === "number" &&
        Number.isFinite(obj.pdf_size_bytes)
          ? Math.max(0, Math.round(obj.pdf_size_bytes))
          : null,
      external_url: type === "LINK" ? externalUrl : null,
      created_at:
        typeof obj.created_at === "string" && obj.created_at
          ? obj.created_at
          : new Date().toISOString(),
    });
  }
  return { ok: true, items };
}

export async function cleanupRemovedModulePdfs(
  previousPdfs: Array<{ pdf_url?: string | null; pdf_public_id?: string | null }>,
  keptUrls: Set<string>
) {
  for (const item of previousPdfs) {
    if (item.pdf_url && !keptUrls.has(item.pdf_url)) {
      await deleteAssignmentDocument(item.pdf_url, item.pdf_public_id ?? null);
    }
  }
}

export function normalizeModulePracticeQuestions(
  raw: unknown
): ModulePracticeQuestion[] {
  if (!Array.isArray(raw)) return [];
  const out: ModulePracticeQuestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const question = String(obj.question ?? "").trim();
    if (!question) continue;
    const rawDiff = String(obj.difficulty ?? "MEDIUM").trim().toUpperCase();
    const difficulty: "EASY" | "MEDIUM" | "HARD" =
      rawDiff === "EASY" || rawDiff === "HARD" ? rawDiff : "MEDIUM";
    const hint = String(obj.hint ?? "").trim().slice(0, 1000) || null;
    out.push({
      id: String(obj.id ?? "").trim() || `pq_${crypto.randomUUID().slice(0, 12)}`,
      question: question.slice(0, 2000),
      hint,
      difficulty,
      created_at:
        typeof obj.created_at === "string" && obj.created_at
          ? obj.created_at
          : new Date().toISOString(),
    });
  }
  return out;
}

export function validateModulePracticeQuestions(
  raw: unknown
): { ok: true; items: ModulePracticeQuestion[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, items: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Practice questions must be an array." };
  }
  if (raw.length > 50) {
    return { ok: false, error: "A module can have at most 50 practice questions." };
  }
  const items: ModulePracticeQuestion[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== "object") {
      return { ok: false, error: `Invalid practice question entry #${i + 1}.` };
    }
    const obj = entry as Record<string, unknown>;
    const question = String(obj.question ?? "").trim();
    if (question.length < 2 || question.length > 2000) {
      return {
        ok: false,
        error: `Practice question #${i + 1} must be between 2 and 2000 characters.`,
      };
    }
    const rawDiff = String(obj.difficulty ?? "MEDIUM").trim().toUpperCase();
    const difficulty: "EASY" | "MEDIUM" | "HARD" =
      rawDiff === "EASY" || rawDiff === "HARD" ? rawDiff : "MEDIUM";
    const hint = String(obj.hint ?? "").trim();
    if (hint.length > 1000) {
      return {
        ok: false,
        error: `Practice question #${i + 1} hint must not exceed 1000 characters.`,
      };
    }
    items.push({
      id: String(obj.id ?? "").trim() || `pq_${crypto.randomUUID().slice(0, 12)}`,
      question,
      hint: hint || null,
      difficulty,
      created_at:
        typeof obj.created_at === "string" && obj.created_at
          ? obj.created_at
          : new Date().toISOString(),
    });
  }
  return { ok: true, items };
}

export async function listDynamicTrainingModules() {
  await ensureDefaultTrainingModules();

  const [modules, activeAssignments, pendingDoubts, existingStudents] =
    await Promise.all([
      db.trainingModule.findMany({
        orderBy: [{ sort_order: "asc" }, { created_at: "asc" }],
      }),
      db.assignment.findMany({
        where: { is_archived: false },
        select: {
          id: true,
          module_id: true,
          module_name: true,
          _count: {
            select: { submissions: true },
          },
        },
      }),
      db.mentorDoubt.findMany({
        where: { status: "PENDING" },
        select: {
          module_name: true,
          student_id: true,
        },
      }),
      db.student.findMany({
        select: { id: true },
      }),
    ]);

  const validStudentIds = new Set(existingStudents.map((s) => s.id));
  const doubtMap = new Map<string, number>();
  for (const row of pendingDoubts) {
    if (row.module_name && validStudentIds.has(row.student_id)) {
      const key = row.module_name.trim().toLowerCase();
      doubtMap.set(key, (doubtMap.get(key) ?? 0) + 1);
    }
  }

  return modules.map((mod) => {
    const modNameLower = mod.name.trim().toLowerCase();
    const linkedActive = activeAssignments.filter(
      (a) =>
        a.module_id === mod.id ||
        (!a.module_id && a.module_name.trim().toLowerCase() === modNameLower)
    );
    const assignmentsCount = linkedActive.length;
    const submissionsCount = linkedActive.reduce(
      (sum, a) => sum + a._count.submissions,
      0
    );
    const doubtsCount = doubtMap.get(modNameLower) ?? 0;

    return {
      id: mod.id,
      name: mod.name,
      description: mod.description,
      details: mod.details,
      sort_order: mod.sort_order,
      assignments_count: assignmentsCount,
      submissions_count: submissionsCount,
      doubts_count: doubtsCount,
      subtopics: normalizeModuleSubtopics((mod as { subtopics?: unknown }).subtopics),
      reference_materials: normalizeModuleReferenceMaterials(
        (mod as { reference_materials?: unknown }).reference_materials
      ),
      practice_questions: normalizeModulePracticeQuestions(
        (mod as { practice_questions?: unknown }).practice_questions
      ),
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
  tx: Transaction,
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
  const stale = await db.assignmentAttachment.findMany({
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
    await db.assignmentAttachment.deleteMany({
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
