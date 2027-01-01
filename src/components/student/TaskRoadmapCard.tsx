"use client";

import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  FolderGit2,
  HelpCircle,
  Lightbulb,
  Paperclip,
} from "lucide-react";
import type { PreviewableDocument } from "@/components/admin/DocumentPreviewModal";
import type {
  ModulePracticeQuestion,
  ModuleReferenceResource,
  ModuleSubtopicResource,
} from "@/lib/training-modules";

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
  moduleId?: string;
  subtopics?: ModuleSubtopicResource[];
  referenceMaterials?: ModuleReferenceResource[];
  practiceQuestions?: ModulePracticeQuestion[];
}

function renderTextWithClickableLinks(text: string) {
  const urlRegex = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;
  const parts = text.split(urlRegex);
  if (parts.length <= 1) return text;

  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^(https?:\/\/|www\.)/i.test(part)) {
      const trailingMatch = part.match(/[.,;:!?)]+$/);
      const trailing = trailingMatch ? trailingMatch[0] : "";
      const cleanPart = trailing ? part.slice(0, -trailing.length) : part;
      const href = /^https?:\/\//i.test(cleanPart)
        ? cleanPart
        : `https://${cleanPart}`;

      return (
        <span key={`link-${idx}`}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="break-all text-cyan-300 underline decoration-cyan-400/50 underline-offset-2 transition hover:text-cyan-200"
          >
            {cleanPart}
          </a>
          {trailing}
        </span>
      );
    }
    return <span key={`text-${idx}`}>{part}</span>;
  });
}

function buildModulePdfPreviewDoc(
  moduleId: string,
  kind: "subtopic" | "reference",
  resourceId: string,
  displayName: string,
  fileSizeBytes: number | null
): PreviewableDocument {
  const previewUrl = `/api/training/module-resources/pdf?moduleId=${encodeURIComponent(moduleId)}&kind=${kind}&resourceId=${encodeURIComponent(resourceId)}`;
  return {
    id: `${kind}-${resourceId}`,
    display_name: displayName,
    original_filename: displayName,
    file_extension: "pdf",
    file_size_bytes: fileSizeBytes ?? 0,
    preview_url: previewUrl,
    download_url: `${previewUrl}&download=1`,
  };
}

export function TaskRoadmapCard({
  index,
  task,
  isSelected = false,
  onSelectCard,
  onSelectAssignment,
  onPreviewAttachment,
}: {
  index: number;
  task: TaskTimelineItem;
  isSelected?: boolean;
  onSelectCard?: (taskId: string) => void;
  onSelectAssignment?: (assignmentId: string) => void;
  onPreviewAttachment?: (attachment: PreviewableDocument) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [subtopicsExpanded, setSubtopicsExpanded] = useState(false);
  const [questionsExpanded, setQuestionsExpanded] = useState(false);
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});
  const [isOverflowing, setIsOverflowing] = useState(false);
  const descRef = useRef<HTMLParagraphElement | null>(null);

  const hasExtraModuleDetails =
    task.phase === "MODULE" &&
    Boolean(task.metaText) &&
    task.metaText !== task.subtitle;
  const hasLongText =
    task.subtitle.trim().length > 95 || task.subtitle.includes("\n");

  useEffect(() => {
    const el = descRef.current;
    if (!el) return;

    const measure = () => {
      if (!el || expanded) return;
      setIsOverflowing(el.scrollHeight > el.clientHeight + 1);
    };

    measure();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [task.subtitle, expanded]);

  const showViewMoreToggle = isOverflowing || hasLongText || hasExtraModuleDetails || expanded;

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

      <article
        onClick={() => onSelectCard?.(task.id)}
        className={`glass-panel flex w-full cursor-pointer flex-col overflow-hidden rounded-2xl border p-4 transition-all duration-200 sm:p-5 ${
          isSelected
            ? "border-amber-400/60 bg-[#141926] ring-1 ring-amber-400/35 shadow-lg shadow-amber-500/5"
            : "border-white/10"
        }`}
      >
        {/* Card Header */}
        <div className="flex shrink-0 flex-wrap items-start justify-between gap-2.5 border-b border-white/10 pb-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-white/10 bg-[#090a0f]/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                {task.stageLabel}
              </span>
              {task.metaText && task.phase !== "MODULE" ? (
                <span className="break-words text-[11px] text-slate-400">
                  {task.metaText}
                </span>
              ) : null}
            </div>
            <h3
              className="mt-2 break-words text-sm font-bold text-white sm:text-base"
              title={task.title}
            >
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
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectAssignment(task.assignmentId!);
                }}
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
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-400/15 px-3 py-1 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-400/25 sm:px-3.5 sm:py-1.5 sm:text-xs"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{task.actionLabel}</span>
              </a>
            ) : null}
          </div>
        </div>

        {/* Dynamic Description + Overall Module Details with Independent View More / View Less */}
        <div className="mt-3 space-y-2">
          <p
            ref={descRef}
            className={`whitespace-pre-line break-words text-xs leading-relaxed text-slate-300 transition-all duration-200 ${
              expanded ? "" : "line-clamp-2"
            }`}
          >
            {renderTextWithClickableLinks(task.subtitle)}
          </p>

          {expanded && hasExtraModuleDetails ? (
            <div className="rounded-xl border border-white/10 bg-[#090a0f]/75 p-3 text-xs leading-relaxed text-slate-300">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                Module Overview &amp; Topics
              </p>
              <p className="mt-1 whitespace-pre-line break-words">
                {renderTextWithClickableLinks(task.metaText ?? "")}
              </p>
            </div>
          ) : null}

          {showViewMoreToggle ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectCard?.(task.id);
                setExpanded((prev) => !prev);
              }}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-400/20"
            >
              <span>{expanded ? "View Less" : "View More"}</span>
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          ) : null}

          {task.attachments && task.attachments.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {task.attachments.map((att) => (
                <div
                  key={att.id}
                  onClick={(e) => e.stopPropagation()}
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

          {task.moduleId && task.subtopics && task.subtopics.length > 0 ? (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-2 rounded-xl border border-white/10 bg-[#090a0f]/75 overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-3 py-2 bg-white/[0.02]">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  <BookOpen className="h-3.5 w-3.5" />
                  Subtopics &amp; Learning Resources
                </span>
                <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                  {task.subtopics.length}
                </span>
              </div>
              <div className="divide-y divide-white/10">
                {(subtopicsExpanded
                  ? task.subtopics
                  : task.subtopics.slice(0, 2)
                ).map((sub) => {
                  const hasPdf = Boolean(sub.pdf_url);
                  const hasLink = Boolean(sub.external_url);
                  const pdfName = sub.pdf_filename || `${sub.name}.pdf`;
                  return (
                    <div
                      key={sub.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-100 break-words">
                          {sub.name}
                        </p>
                        {sub.resource_title ? (
                          <p className="text-[11px] text-slate-400 break-words">
                            {renderTextWithClickableLinks(sub.resource_title)}
                          </p>
                        ) : null}
                      </div>
                      {hasPdf || hasLink ? (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {hasPdf && onPreviewAttachment ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onPreviewAttachment(
                                  buildModulePdfPreviewDoc(
                                    task.moduleId!,
                                    "subtopic",
                                    sub.id,
                                    pdfName,
                                    sub.pdf_size_bytes
                                  )
                                );
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 transition hover:bg-cyan-400/20"
                            >
                              <FileText className="h-3 w-3" />
                              View PDF
                            </button>
                          ) : null}
                          {hasLink ? (
                            <a
                              href={sub.external_url!}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-400/20"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Open Link
                            </a>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              {task.subtopics.length > 2 ? (
                <div className="border-t border-white/10 bg-white/[0.02] px-3 py-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCard?.(task.id);
                      setSubtopicsExpanded((prev) => !prev);
                    }}
                    aria-expanded={subtopicsExpanded}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-400/20"
                  >
                    <span>
                      {subtopicsExpanded
                        ? "View Less"
                        : `View More (+${task.subtopics.length - 2} more)`}
                    </span>
                    {subtopicsExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {task.moduleId &&
          task.referenceMaterials &&
          task.referenceMaterials.length > 0 ? (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-2 rounded-xl border border-white/10 bg-[#090a0f]/75 overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-3 py-2 bg-white/[0.02]">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  <Paperclip className="h-3.5 w-3.5" />
                  Overall Reference Materials
                </span>
                <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                  {task.referenceMaterials.length}
                </span>
              </div>
              <div className="divide-y divide-white/10">
                {task.referenceMaterials.map((ref) => {
                  const isPdf = ref.type === "PDF" && Boolean(ref.pdf_url);
                  const isLink = ref.type === "LINK" && Boolean(ref.external_url);
                  if (!isPdf && !isLink) return null;
                  const pdfDoc = isPdf
                    ? buildModulePdfPreviewDoc(
                        task.moduleId!,
                        "reference",
                        ref.id,
                        ref.pdf_filename || `${ref.title}.pdf`,
                        ref.pdf_size_bytes
                      )
                    : null;
                  return (
                    <div
                      key={ref.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1 flex items-center gap-2">
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            isPdf
                              ? "border border-cyan-400/30 bg-cyan-400/10 text-cyan-300"
                              : "border border-amber-400/30 bg-amber-400/10 text-amber-300"
                          }`}
                        >
                          {ref.type}
                        </span>
                        {isLink ? (
                          <a
                            href={ref.external_url!}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="font-medium text-amber-200 underline decoration-amber-400/40 underline-offset-2 transition hover:text-amber-100 break-words"
                          >
                            {ref.title}
                          </a>
                        ) : (
                          <span className="font-medium text-slate-100 break-words">
                            {ref.title}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {pdfDoc && onPreviewAttachment ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPreviewAttachment(pdfDoc);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 transition hover:bg-cyan-400/20"
                          >
                            <FileText className="h-3 w-3" />
                            View PDF
                          </button>
                        ) : null}
                        {pdfDoc ? (
                          <a
                            href={pdfDoc.download_url}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-white/10"
                          >
                            <Download className="h-3 w-3" />
                            Download
                          </a>
                        ) : null}
                        {isLink ? (
                          <a
                            href={ref.external_url!}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-400/20"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Open Link
                          </a>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {task.practiceQuestions && task.practiceQuestions.length > 0 ? (() => {
            const hasMoreQuestions = task.practiceQuestions.length > 2;
            const hasLongQuestionText = task.practiceQuestions.some(
              (pq) => pq.question.trim().length > 100 || pq.question.includes("\n")
            );
            const showQuestionsToggle = hasMoreQuestions || hasLongQuestionText;

            return (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mt-2 rounded-xl border border-white/10 bg-[#090a0f]/75 overflow-hidden"
              >
                <div className="flex items-center justify-between border-b border-white/10 px-3 py-2 bg-white/[0.02]">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                    <HelpCircle className="h-3.5 w-3.5" />
                    Practice Questions
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                    {task.practiceQuestions.length}
                  </span>
                </div>
                <div className="divide-y divide-white/10">
                  {(questionsExpanded
                    ? task.practiceQuestions
                    : task.practiceQuestions.slice(0, 2)
                  ).map((pq, qIdx) => {
                    const diffBadge =
                      pq.difficulty === "HARD"
                        ? "border-rose-400/30 bg-rose-400/10 text-rose-300"
                        : pq.difficulty === "EASY"
                          ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                          : "border-amber-400/30 bg-amber-400/10 text-amber-300";
                    const hintOpen = Boolean(revealedHints[pq.id]);
                    return (
                      <div key={pq.id} className="space-y-1.5 px-3 py-2.5 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p
                            className={`min-w-0 flex-1 whitespace-pre-line break-words font-medium text-slate-100 ${
                              questionsExpanded ? "" : "line-clamp-2"
                            }`}
                          >
                            <span className="mr-1.5 font-mono text-[11px] font-bold text-cyan-300">
                              Q{qIdx + 1}.
                            </span>
                            {renderTextWithClickableLinks(pq.question)}
                          </p>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${diffBadge}`}
                          >
                            {pq.difficulty}
                          </span>
                        </div>
                        {pq.hint ? (
                          <div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRevealedHints((prev) => ({
                                  ...prev,
                                  [pq.id]: !prev[pq.id],
                                }));
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:underline"
                            >
                              <Lightbulb className="h-3 w-3" />
                              <span>{hintOpen ? "Hide Hint" : "Show Hint"}</span>
                            </button>
                            {hintOpen ? (
                              <p className="mt-1 rounded-lg border border-amber-400/20 bg-amber-400/5 px-2.5 py-1.5 text-[11px] text-amber-100 whitespace-pre-line break-words">
                                {renderTextWithClickableLinks(pq.hint)}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                {showQuestionsToggle ? (
                  <div className="border-t border-white/10 bg-white/[0.02] px-3 py-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectCard?.(task.id);
                        setQuestionsExpanded((prev) => !prev);
                      }}
                      aria-expanded={questionsExpanded}
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 transition hover:bg-cyan-400/20"
                    >
                      <span>
                        {questionsExpanded
                          ? "View Less"
                          : hasMoreQuestions
                            ? `View More (+${task.practiceQuestions.length - 2} more)`
                            : "View More"}
                      </span>
                      {questionsExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })() : null}
        </div>
      </article>
    </div>
  );
}
