"use client";

import { useState } from "react";
import {
  FileText,
  Link2,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  ModuleReferenceResource,
  ModuleSubtopicResource,
} from "@/lib/training-modules";

interface ModuleResourcesEditorProps {
  subtopics: ModuleSubtopicResource[];
  referenceMaterials: ModuleReferenceResource[];
  onChangeSubtopics: (next: ModuleSubtopicResource[]) => void;
  onChangeReferenceMaterials: (next: ModuleReferenceResource[]) => void;
  onUploadError: (message: string) => void;
  disabled?: boolean;
}

function makeTempId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatKb(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ModuleResourcesEditor({
  subtopics,
  referenceMaterials,
  onChangeSubtopics,
  onChangeReferenceMaterials,
  onUploadError,
  disabled = false,
}: ModuleResourcesEditorProps) {
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  const uploadPdfFile = async (
    key: string,
    file: File
  ): Promise<{
    pdf_url: string;
    pdf_public_id: string | null;
    pdf_filename: string;
    pdf_size_bytes: number;
  } | null> => {
    setUploadingKey(key);
    onUploadError("");
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/admin/training/modules/upload-pdf", {
        method: "POST",
        body: fd,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Unable to upload PDF.");
      }
      return body;
    } catch (err) {
      onUploadError(err instanceof Error ? err.message : "PDF upload failed.");
      return null;
    } finally {
      setUploadingKey(null);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-white/10 bg-[#07080d]/80 p-3.5">
      {/* Subtopics & Per-Subtopic Resources */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-white">
              Module Subtopics &amp; Resources ({subtopics.length})
            </p>
            <p className="text-[11px] text-slate-400">
              Each subtopic can have its own PDF and/or external learning link.
            </p>
          </div>
          <button
            type="button"
            disabled={disabled || uploadingKey !== null}
            onClick={() =>
              onChangeSubtopics([
                ...subtopics,
                {
                  id: makeTempId("sub"),
                  name: "",
                  resource_title: null,
                  pdf_url: null,
                  pdf_public_id: null,
                  pdf_filename: null,
                  pdf_size_bytes: null,
                  external_url: null,
                },
              ])
            }
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-400/20 disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
            <span>Add Subtopic</span>
          </button>
        </div>

        {subtopics.length > 0 ? (
          <div className="space-y-2.5">
            {subtopics.map((sub, idx) => {
              const key = `sub-${sub.id}`;
              const isUploading = uploadingKey === key;
              return (
                <div
                  key={sub.id}
                  className="space-y-2 rounded-xl border border-white/10 bg-[#0e1118] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-amber-300">
                      Subtopic #{idx + 1}
                    </span>
                    <button
                      type="button"
                      disabled={disabled || isUploading}
                      onClick={() =>
                        onChangeSubtopics(subtopics.filter((s) => s.id !== sub.id))
                      }
                      className="rounded-md p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-40"
                      title="Remove subtopic"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={sub.name}
                      disabled={disabled}
                      onChange={(e) =>
                        onChangeSubtopics(
                          subtopics.map((s) =>
                            s.id === sub.id ? { ...s, name: e.target.value } : s
                          )
                        )
                      }
                      placeholder="Subtopic name * (e.g. Python Introduction)"
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={sub.resource_title ?? ""}
                      disabled={disabled}
                      onChange={(e) =>
                        onChangeSubtopics(
                          subtopics.map((s) =>
                            s.id === sub.id
                              ? { ...s, resource_title: e.target.value || null }
                              : s
                          )
                        )
                      }
                      placeholder="Optional resource title"
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#090a0f] px-2.5 py-1.5">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-amber-200 hover:text-amber-100">
                        {isUploading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isUploading
                            ? "Uploading PDF..."
                            : sub.pdf_url
                              ? "Replace PDF"
                              : "Upload PDF"}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,application/pdf"
                          disabled={disabled || isUploading}
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (!file) return;
                            const uploaded = await uploadPdfFile(key, file);
                            if (uploaded) {
                              onChangeSubtopics(
                                subtopics.map((s) =>
                                  s.id === sub.id ? { ...s, ...uploaded } : s
                                )
                              );
                            }
                          }}
                        />
                      </label>
                      {sub.pdf_url ? (
                        <span className="inline-flex min-w-0 flex-1 items-center justify-between gap-1 text-[11px] text-emerald-300">
                          <span className="truncate">
                            {sub.pdf_filename || "PDF attached"}{" "}
                            {sub.pdf_size_bytes ? `(${formatKb(sub.pdf_size_bytes)})` : ""}
                          </span>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                              onChangeSubtopics(
                                subtopics.map((s) =>
                                  s.id === sub.id
                                    ? {
                                        ...s,
                                        pdf_url: null,
                                        pdf_public_id: null,
                                        pdf_filename: null,
                                        pdf_size_bytes: null,
                                      }
                                    : s
                                )
                              )
                            }
                            className="shrink-0 text-slate-400 hover:text-rose-300"
                            title="Remove PDF"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ) : null}
                    </div>

                    <input
                      type="url"
                      value={sub.external_url ?? ""}
                      disabled={disabled}
                      onChange={(e) =>
                        onChangeSubtopics(
                          subtopics.map((s) =>
                            s.id === sub.id
                              ? { ...s, external_url: e.target.value || null }
                              : s
                          )
                        )
                      }
                      placeholder="External URL (https://...)"
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Overall Module Reference Materials */}
      <div className="space-y-2.5 border-t border-white/10 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-white">
              Overall Reference Materials ({referenceMaterials.length})
            </p>
            <p className="text-[11px] text-slate-400">
              Module-wide PDFs and external links shown separately from subtopics.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={disabled || uploadingKey !== null}
              onClick={() =>
                onChangeReferenceMaterials([
                  ...referenceMaterials,
                  {
                    id: makeTempId("ref"),
                    type: "PDF",
                    title: "",
                    pdf_url: null,
                    pdf_public_id: null,
                    pdf_filename: null,
                    pdf_size_bytes: null,
                    external_url: null,
                    created_at: new Date().toISOString(),
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/20 disabled:opacity-40"
            >
              <FileText className="h-3 w-3" />
              <span>Add PDF</span>
            </button>
            <button
              type="button"
              disabled={disabled || uploadingKey !== null}
              onClick={() =>
                onChangeReferenceMaterials([
                  ...referenceMaterials,
                  {
                    id: makeTempId("ref"),
                    type: "LINK",
                    title: "",
                    pdf_url: null,
                    pdf_public_id: null,
                    pdf_filename: null,
                    pdf_size_bytes: null,
                    external_url: "",
                    created_at: new Date().toISOString(),
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-400/20 disabled:opacity-40"
            >
              <Link2 className="h-3 w-3" />
              <span>Add Link</span>
            </button>
          </div>
        </div>

        {referenceMaterials.length > 0 ? (
          <div className="space-y-2">
            {referenceMaterials.map((refItem) => {
              const key = `ref-${refItem.id}`;
              const isUploading = uploadingKey === key;
              return (
                <div
                  key={refItem.id}
                  className="grid gap-2 rounded-xl border border-white/10 bg-[#0e1118] p-2.5 sm:grid-cols-12 sm:items-center"
                >
                  <div className="sm:col-span-5">
                    <input
                      type="text"
                      value={refItem.title}
                      disabled={disabled}
                      onChange={(e) =>
                        onChangeReferenceMaterials(
                          referenceMaterials.map((r) =>
                            r.id === refItem.id ? { ...r, title: e.target.value } : r
                          )
                        )
                      }
                      placeholder={
                        refItem.type === "PDF"
                          ? "Reference PDF title *"
                          : "Reference link title *"
                      }
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-6">
                    {refItem.type === "PDF" ? (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#090a0f] px-2.5 py-1.5">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-amber-200 hover:text-amber-100">
                          {isUploading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {isUploading
                              ? "Uploading..."
                              : refItem.pdf_url
                                ? "Replace PDF"
                                : "Upload PDF *"}
                          </span>
                          <input
                            type="file"
                            accept=".pdf,application/pdf"
                            disabled={disabled || isUploading}
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (!file) return;
                              const uploaded = await uploadPdfFile(key, file);
                              if (uploaded) {
                                onChangeReferenceMaterials(
                                  referenceMaterials.map((r) =>
                                    r.id === refItem.id
                                      ? {
                                          ...r,
                                          ...uploaded,
                                          title:
                                            r.title.trim() ||
                                            uploaded.pdf_filename.replace(/\.pdf$/i, ""),
                                        }
                                      : r
                                  )
                                );
                              }
                            }}
                          />
                        </label>
                        {refItem.pdf_url ? (
                          <span className="min-w-0 flex-1 truncate text-[11px] text-emerald-300">
                            {refItem.pdf_filename || "PDF attached"}{" "}
                            {refItem.pdf_size_bytes
                              ? `(${formatKb(refItem.pdf_size_bytes)})`
                              : ""}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <input
                        type="url"
                        value={refItem.external_url ?? ""}
                        disabled={disabled}
                        onChange={(e) =>
                          onChangeReferenceMaterials(
                            referenceMaterials.map((r) =>
                              r.id === refItem.id
                                ? { ...r, external_url: e.target.value }
                                : r
                            )
                          )
                        }
                        placeholder="https://..."
                        className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
                      />
                    )}
                  </div>

                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={disabled || isUploading}
                      onClick={() =>
                        onChangeReferenceMaterials(
                          referenceMaterials.filter((r) => r.id !== refItem.id)
                        )
                      }
                      className="rounded-md p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-40"
                      title="Delete reference"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
