export type DbSubmissionStatus = "PENDING_REVIEW" | "GRADED" | "NEEDS_REVISION";

export type SubmissionFilterStatus =
  | "ALL"
  | "SUBMITTED"
  | "NOT_SUBMITTED"
  | "LATE_SUBMISSION"
  | "UNDER_REVIEW"
  | "EVALUATED";

export type SubmissionCategoryMode =
  | "ALL"
  | "STUDENT"
  | "MODULE"
  | "ASSIGNMENT"
  | "BATCH";

export interface SubmissionAttachmentRef {
  id: string;
  display_name: string;
  original_filename: string;
  file_extension: string;
  mime_type: string;
  file_size_bytes: number;
  download_url: string;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  rangeStart: number;
  rangeEnd: number;
}

export function isSubmissionLate(
  submittedAt: string | Date | null | undefined,
  deadline: string | Date | null | undefined
): boolean {
  if (!submittedAt || !deadline) return false;
  const submittedMs = new Date(submittedAt).getTime();
  const deadlineMs = new Date(deadline).getTime();
  if (!Number.isFinite(submittedMs) || !Number.isFinite(deadlineMs)) {
    return false;
  }
  return submittedMs > deadlineMs;
}

export function paginateList<T>(
  items: T[],
  requestedPage: number,
  pageSize = 5
): { items: T[]; pagination: PaginationMeta } {
  const safePageSize = Math.max(1, pageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const page = Math.min(Math.max(1, requestedPage || 1), totalPages);
  const startIndex = (page - 1) * safePageSize;
  const paged = items.slice(startIndex, startIndex + safePageSize);
  const rangeStart = totalItems === 0 ? 0 : startIndex + 1;
  const rangeEnd = totalItems === 0 ? 0 : Math.min(startIndex + paged.length, totalItems);

  return {
    items: paged,
    pagination: {
      page,
      pageSize: safePageSize,
      totalItems,
      totalPages,
      rangeStart,
      rangeEnd,
    },
  };
}

export function getSubmissionStatusLabel(
  dbStatus: DbSubmissionStatus | "NOT_SUBMITTED",
  isLate = false
): string {
  if (dbStatus === "NOT_SUBMITTED") return "Not Submitted";
  if (dbStatus === "GRADED") return isLate ? "Evaluated (Late)" : "Evaluated";
  if (dbStatus === "NEEDS_REVISION") return isLate ? "Needs Revision (Late)" : "Needs Revision";
  return isLate ? "Under Review (Late)" : "Under Review";
}
