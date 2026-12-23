"use client";

import { Download, ExternalLink, Eye, FileText, X } from "lucide-react";
import {
  formatFileSize,
  type PreviewableDocument,
} from "@/components/admin/DocumentPreviewModal";
import {
  formatIsoToIst12HourTime,
  formatIsoToIstDdMmYyyy,
} from "@/lib/ist-time";
import { getSubmissionStatusLabel } from "@/lib/submission-helpers";

export interface StudentSubmissionRecord {
  id: string;
  assignment_id: string;
  assignment_title: string;
  assignment_description?: string;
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
  github_url: string;
  branch_name: string;
  note: string | null;
  status: "PENDING_REVIEW" | "GRADED" | "NEEDS_REVISION";
  marks: number | null;
  feedback: string | null;
  graded_by: string | null;
  is_late: boolean;
  submitted_at: string;
  updated_at: string;
  graded_at: string | null;
}

interface SubmissionDetailsModalProps {
  submission: StudentSubmissionRecord | null;
  onClose: () => void;
  onPreviewDocument?: (doc: PreviewableDocument) => void;
}

export function SubmissionDetailsModal({
  submission,
  onClose,
  onPreviewDocument,
}: SubmissionDetailsModalProps) {
  if (!submission) return null;

  const statusBadgeClass =
    submission.status === "GRADED"
      ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
      : submission.status === "NEEDS_REVISION"
        ? "border-orange-400/35 bg-orange-400/15 text-orange-300"
        : "border-amber-400/35 bg-amber-400/15 text-amber-300";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Submission Details"
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Submission Details
            </p>
            <h3 className="truncate text-base font-bold text-white">
              {submission.assignment_title}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {submission.module_name} · Max {submission.max_marks} marks
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeClass}`}
            >
              {getSubmissionStatusLabel(submission.status, submission.is_late)}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close submission details"
              className="rounded-lg border border-white/10 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="perfionix-scrollbar min-h-0 flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          <div className="grid gap-3 rounded-xl border border-white/10 bg-[#090a0f] p-4 sm:grid-cols-2">
            <div>
              <span className="text-slate-400">Submitted At:</span>{" "}
              <span className="text-slate-200">
                {formatIsoToIstDdMmYyyy(submission.submitted_at)},{" "}
                {formatIsoToIst12HourTime(submission.submitted_at)} IST
              </span>
            </div>
            <div>
              <span className="text-slate-400">Last Updated:</span>{" "}
              <span className="text-slate-200">
                {formatIsoToIstDdMmYyyy(submission.updated_at)},{" "}
                {formatIsoToIst12HourTime(submission.updated_at)} IST
              </span>
            </div>
            <div>
              <span className="text-slate-400">Assignment Deadline:</span>{" "}
              <span className="text-slate-200">
                {submission.deadline
                  ? `${formatIsoToIstDdMmYyyy(submission.deadline)}, ${formatIsoToIst12HourTime(submission.deadline)} IST`
                  : "Open (No deadline)"}
              </span>
            </div>
            <div>
              <span className="text-slate-400">Obtained Marks:</span>{" "}
              <span className="font-semibold text-amber-300">
                {submission.marks !== null
                  ? `${submission.marks} / ${submission.max_marks}`
                  : `Pending (Max ${submission.max_marks})`}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#090a0f] p-4 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Submitted GitHub Repository
            </p>
            <a
              href={submission.github_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-start gap-1.5 break-all font-mono text-cyan-300 hover:underline"
            >
              <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{submission.github_url}</span>
            </a>
            <p className="text-slate-400">
              Branch:{" "}
              <span className="font-medium text-slate-200">
                {submission.branch_name || "main"}
              </span>
            </p>
          </div>

          {submission.note ? (
            <div className="rounded-xl border border-white/10 bg-[#090a0f] p-4 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Your Submission Note
              </p>
              <p className="whitespace-pre-wrap break-words text-slate-200">
                {submission.note}
              </p>
            </div>
          ) : null}

          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              Mentor Feedback
            </p>
            {submission.feedback ? (
              <p className="whitespace-pre-wrap break-words text-emerald-100">
                {submission.feedback}
              </p>
            ) : (
              <p className="text-slate-400">
                No mentor feedback has been added yet.
              </p>
            )}
            {submission.graded_at ? (
              <p className="pt-1 text-[10px] text-slate-400">
                Evaluated on {formatIsoToIstDdMmYyyy(submission.graded_at)},{" "}
                {formatIsoToIst12HourTime(submission.graded_at)} IST
              </p>
            ) : null}
          </div>

          <div className="rounded-xl border border-white/10 bg-[#090a0f] p-4 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Assignment Attachments &amp; Documents
            </p>
            {submission.attachments.length === 0 ? (
              <p className="text-slate-400">
                No document attachments associated with this assignment.
              </p>
            ) : (
              <div className="space-y-1.5">
                {submission.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <span className="truncate font-medium text-white">
                        {att.display_name} ({formatFileSize(att.file_size_bytes)})
                      </span>
                    </div>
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
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-white/10 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
