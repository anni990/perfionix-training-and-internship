"use client";

import { Download, ExternalLink, FileText, X } from "lucide-react";

export interface PreviewableDocument {
  id: string;
  display_name: string;
  description?: string;
  original_filename: string;
  file_extension: string;
  file_size_bytes: number;
  preview_url: string;
  download_url: string;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentPreviewModal({
  documentItem,
  onClose,
}: {
  documentItem: PreviewableDocument | null;
  onClose: () => void;
}) {
  if (!documentItem) return null;

  const isPdf = documentItem.file_extension.toLowerCase() === "pdf";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Assignment Document Viewer"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-bold text-white">
              {documentItem.display_name}
            </h2>
            <p className="truncate text-xs text-slate-400">
              {documentItem.original_filename} ·{" "}
              {documentItem.file_extension.toUpperCase()} ·{" "}
              {formatFileSize(documentItem.file_size_bytes)}
            </p>
            {documentItem.description ? (
              <p className="mt-1 truncate text-xs text-slate-300">
                {documentItem.description}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isPdf ? (
              <a
                href={documentItem.preview_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open in New Tab</span>
              </a>
            ) : null}
            <a
              href={documentItem.download_url}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="rounded-lg border border-white/15 bg-white/[0.04] p-2 text-slate-300 hover:bg-white/[0.08]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[#07080d] p-4 sm:p-6">
          {isPdf ? (
            <iframe
              src={documentItem.preview_url}
              title={`Preview of ${documentItem.display_name}`}
              className="h-[68vh] w-full rounded-xl border border-white/10 bg-white"
            />
          ) : (
            <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-white/10 bg-[#0e1118] p-8 text-center">
              <FileText className="h-12 w-12 text-cyan-400" />
              <p className="mt-3 text-base font-semibold text-white">
                {documentItem.display_name}
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-400">
                Inline browser rendering supports PDF files. Download this{" "}
                {documentItem.file_extension.toUpperCase()} document to view or
                edit it locally in Microsoft Word, then use Replace to upload the
                updated copy.
              </p>
              <a
                href={documentItem.download_url}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300"
              >
                <Download className="h-4 w-4" />
                <span>Download {documentItem.file_extension.toUpperCase()}</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
