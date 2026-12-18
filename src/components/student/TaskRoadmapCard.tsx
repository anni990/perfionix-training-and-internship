"use client";

import { Check, ExternalLink, FolderGit2, Paperclip } from "lucide-react";
import type { PreviewableDocument } from "@/components/admin/DocumentPreviewModal";

export interface TaskTimelineItem {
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
  attachments?: PreviewableDocument[];
}

export function TaskRoadmapCard({
  index,
  task,
  onSelectAssignment,
  onPreviewAttachment,
}: {
  index: number;
  task: TaskTimelineItem;
  onSelectAssignment?: (assignmentId: string) => void;
  onPreviewAttachment?: (attachment: PreviewableDocument) => void;
}) {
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
    <div className="relative">
      <span
        aria-hidden="true"
        className={`absolute -left-6 top-5 flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-bold ${nodeClass}`}
      >
        {isCompleted ? <Check className="h-3.5 w-3.5" /> : index + 1}
      </span>

      <article className="glass-panel glass-panel-hover flex h-[230px] w-full flex-col overflow-hidden rounded-2xl p-4 sm:h-[215px] sm:p-5">
        {/* Fixed Card Header */}
        <div className="flex shrink-0 flex-wrap items-start justify-between gap-2.5 border-b border-white/10 pb-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-white/10 bg-[#090a0f]/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                {task.stageLabel}
              </span>
              {task.metaText ? (
                <span className="truncate text-[11px] text-slate-400">
                  {task.metaText}
                </span>
              ) : null}
            </div>
            <h3 className="mt-2 truncate text-sm font-bold text-white sm:text-base" title={task.title}>
              {task.title}
            </h3>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 sm:flex-col sm:items-end">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
            >
              {task.statusLabel}
            </span>

            {task.assignmentId && task.actionLabel && onSelectAssignment ? (
              <button
                type="button"
                onClick={() => onSelectAssignment(task.assignmentId!)}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-3 py-1 text-[11px] font-semibold text-slate-950 transition hover:brightness-105 sm:px-3.5 sm:py-1.5 sm:text-xs"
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
                className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-400/15 px-3 py-1 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-400/25 sm:px-3.5 sm:py-1.5 sm:text-xs"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{task.actionLabel}</span>
              </a>
            ) : null}
          </div>
        </div>

        {/* Independently Scrollable Content Area */}
        <div className="perfionix-scrollbar mt-3 min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y pr-1.5">
          <p className="whitespace-pre-line break-words text-xs leading-relaxed text-slate-300">
            {task.subtitle}
          </p>

          {task.attachments && task.attachments.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {task.attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex max-w-full items-center gap-1 rounded-lg border border-white/10 bg-[#090a0f]/80 px-2.5 py-1 text-[11px]"
                >
                  <Paperclip className="h-3 w-3 shrink-0 text-amber-300" />
                  <span className="max-w-[160px] truncate text-slate-200">
                    {att.display_name}
                  </span>
                  {onPreviewAttachment ? (
                    <button
                      type="button"
                      onClick={() => onPreviewAttachment(att)}
                      className="ml-1 shrink-0 text-cyan-300 hover:underline"
                    >
                      Preview
                    </button>
                  ) : null}
                  <span className="text-slate-600">·</span>
                  <a
                    href={att.download_url}
                    className="shrink-0 text-amber-300 hover:underline"
                  >
                    Download
                  </a>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </article>
    </div>
  );
}
