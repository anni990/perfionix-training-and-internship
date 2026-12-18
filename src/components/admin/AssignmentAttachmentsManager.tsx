"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Download,
  Eye,
  FileText,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import {
  formatFileSize,
  type PreviewableDocument,
} from "@/components/admin/DocumentPreviewModal";
import { validateAssignmentDocumentMeta } from "@/lib/validation";

export interface AdminAttachmentItem extends PreviewableDocument {
  assignment_id: string | null;
  mime_type: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface UploadTask {
  tempId: string;
  fileName: string;
  fileSize: number;
  progress: number;
}

interface FailedUploadTask {
  tempId: string;
  file: File;
  error: string;
}

function uploadWithProgress(
  url: string,
  formData: FormData,
  onProgress: (pct: number) => void
): Promise<AdminAttachmentItem> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    xhr.withCredentials = true;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300 && parsed.attachment) {
          onProgress(100);
          resolve(parsed.attachment as AdminAttachmentItem);
        } else {
          reject(new Error(parsed.error || "Document upload failed."));
        }
      } catch {
        reject(new Error("Unexpected server response while uploading."));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error while uploading document."));
    };

    xhr.send(formData);
  });
}

interface AssignmentAttachmentsManagerProps {
  assignmentId?: string | null;
  attachments: AdminAttachmentItem[];
  maxFileSizeBytes: number;
  maxFileSizeMb: number;
  disabled?: boolean;
  onAttachmentsChange: (
    updater: (prev: AdminAttachmentItem[]) => AdminAttachmentItem[]
  ) => void;
  onPreview: (doc: AdminAttachmentItem) => void;
  onUploadStateChange?: (state: {
    isUploading: boolean;
    failedCount: number;
  }) => void;
  onSyncNotice?: (msg: string) => void;
  onSyncError?: (msg: string) => void;
  onMutated?: () => void;
}

export function AssignmentAttachmentsManager({
  assignmentId,
  attachments,
  maxFileSizeBytes,
  maxFileSizeMb,
  disabled = false,
  onAttachmentsChange,
  onPreview,
  onUploadStateChange,
  onSyncNotice,
  onSyncError,
  onMutated,
}: AssignmentAttachmentsManagerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<UploadTask[]>([]);
  const [failedUploads, setFailedUploads] = useState<FailedUploadTask[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  // Replace state
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const [replaceProgress, setReplaceProgress] = useState(0);

  useEffect(() => {
    onUploadStateChange?.({
      isUploading: uploadQueue.length > 0 || Boolean(replacingId),
      failedCount: failedUploads.length,
    });
  }, [uploadQueue.length, replacingId, failedUploads.length, onUploadStateChange]);

  // Inline metadata editor state
  const [editingMetaId, setEditingMetaId] = useState<string | null>(null);
  const [metaNameDraft, setMetaNameDraft] = useState("");
  const [metaDescDraft, setMetaDescDraft] = useState("");
  const [savingMetaId, setSavingMetaId] = useState<string | null>(null);

  // Confirmation popup before removing existing attachment
  const [confirmDeleteItem, setConfirmDeleteItem] =
    useState<AdminAttachmentItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const uploadSingleFile = async (file: File) => {
    const validationError = validateAssignmentDocumentMeta(
      { size: file.size, type: file.type, name: file.name },
      maxFileSizeBytes
    );
    if (validationError) {
      const msg = `${file.name}: ${validationError}`;
      setLocalError(msg);
      onSyncError?.(msg);
      return;
    }

    const tempId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setUploadQueue((prev) => [
      ...prev,
      { tempId, fileName: file.name, fileSize: file.size, progress: 5 },
    ]);

    try {
      const fd = new FormData();
      fd.append("file", file);
      if (assignmentId) {
        fd.append("assignmentId", assignmentId);
      }

      const created = await uploadWithProgress(
        "/api/admin/training/attachments",
        fd,
        (pct) => {
          setUploadQueue((prev) =>
            prev.map((q) => (q.tempId === tempId ? { ...q, progress: pct } : q))
          );
        }
      );

      onAttachmentsChange((prev) => [...prev, created]);
      onSyncNotice?.(`Uploaded "${created.display_name}" successfully.`);
      onMutated?.();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to upload attachment.";
      setLocalError(`${file.name}: ${msg}`);
      setFailedUploads((prev) => [...prev, { tempId, file, error: msg }]);
      onSyncError?.(`${file.name}: ${msg}`);
    } finally {
      setUploadQueue((prev) => prev.filter((q) => q.tempId !== tempId));
    }
  };

  const handleFilesSelected = async (files: FileList | File[]) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0 || disabled) return;
    setLocalError(null);
    await Promise.all(fileArray.map((file) => uploadSingleFile(file)));
  };

  const retryFailedUpload = async (failed: FailedUploadTask) => {
    setFailedUploads((prev) => prev.filter((f) => f.tempId !== failed.tempId));
    setLocalError(null);
    await uploadSingleFile(failed.file);
  };

  const dismissFailedUpload = (tempId: string) => {
    setFailedUploads((prev) => prev.filter((f) => f.tempId !== tempId));
  };

  const triggerReplaceFor = (id: string) => {
    setReplaceTargetId(id);
    if (replaceInputRef.current) {
      replaceInputRef.current.value = "";
      replaceInputRef.current.click();
    }
  };

  const handleReplaceFileChosen = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    const targetId = replaceTargetId;
    setReplaceTargetId(null);
    if (!file || !targetId) return;

    setLocalError(null);
    const validationError = validateAssignmentDocumentMeta(
      { size: file.size, type: file.type, name: file.name },
      maxFileSizeBytes
    );
    if (validationError) {
      setLocalError(validationError);
      onSyncError?.(validationError);
      return;
    }

    setReplacingId(targetId);
    setReplaceProgress(10);
    try {
      const fd = new FormData();
      fd.append("file", file);

      const updated = await uploadWithProgress(
        `/api/admin/training/attachments/${targetId}/replace`,
        fd,
        (pct) => setReplaceProgress(pct)
      );

      onAttachmentsChange((prev) =>
        prev.map((item) => (item.id === targetId ? updated : item))
      );
      onSyncNotice?.(`Replaced document for "${updated.display_name}".`);
      onMutated?.();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Replacement upload failed. Existing file preserved.";
      setLocalError(msg);
      onSyncError?.(msg);
    } finally {
      setReplacingId(null);
      setReplaceProgress(0);
    }
  };

  const startMetaEdit = (att: AdminAttachmentItem) => {
    setEditingMetaId(att.id);
    setMetaNameDraft(att.display_name);
    setMetaDescDraft(att.description || "");
    setLocalError(null);
  };

  const saveMetaEdit = async (id: string) => {
    const trimmedName = metaNameDraft.trim();
    if (!trimmedName) {
      setLocalError("Attachment display name cannot be empty.");
      return;
    }

    setSavingMetaId(id);
    setLocalError(null);
    try {
      const res = await fetch(`/api/admin/training/attachments/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          displayName: trimmedName,
          description: metaDescDraft.trim(),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Failed to update attachment details.");
      }
      onAttachmentsChange((prev) =>
        prev.map((item) => (item.id === id ? body.attachment : item))
      );
      setEditingMetaId(null);
      onSyncNotice?.("Attachment details updated.");
      onMutated?.();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to update attachment.";
      setLocalError(msg);
      onSyncError?.(msg);
    } finally {
      setSavingMetaId(null);
    }
  };

  const confirmDeleteAttachment = async () => {
    if (!confirmDeleteItem || deletingId) return;
    const target = confirmDeleteItem;
    setDeletingId(target.id);
    setLocalError(null);
    try {
      const res = await fetch(`/api/admin/training/attachments/${target.id}`, {
        method: "DELETE",
        cache: "no-store",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Failed to remove attachment.");
      }
      onAttachmentsChange((prev) => prev.filter((item) => item.id !== target.id));
      setConfirmDeleteItem(null);
      onSyncNotice?.(`Removed "${target.display_name}".`);
      onMutated?.();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to delete attachment.";
      setLocalError(msg);
      onSyncError?.(msg);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-300">
          Assignment Attachments{" "}
          <span className="text-[11px] font-normal text-slate-400">
            (PDF, DOC, DOCX · Max {maxFileSizeMb} MB each)
          </span>
        </label>
        <span className="text-[11px] text-slate-400">
          {attachments.length} file{attachments.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Drag & Drop Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!disabled && e.dataTransfer.files?.length) {
            void handleFilesSelected(e.dataTransfer.files);
          }
        }}
        className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-4 text-center transition ${
          isDragging
            ? "border-amber-300 bg-amber-400/10"
            : "border-white/15 bg-[#090a0f] hover:border-amber-300/50"
        }`}
      >
        <UploadCloud className="h-5 w-5 text-amber-300" />
        <p className="mt-1.5 text-xs text-slate-300">
          Drag & drop assignment documents here, or{" "}
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (fileInputRef.current) {
                fileInputRef.current.value = "";
                fileInputRef.current.click();
              }
            }}
            className="font-semibold text-amber-300 underline-offset-2 hover:underline disabled:opacity-50"
          >
            Browse Files
          </button>
        </p>
        <p className="mt-0.5 text-[10px] text-slate-500">
          Multiple .pdf, .doc, or .docx files supported
        </p>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleFilesSelected(e.target.files);
            }
          }}
          className="hidden"
        />

        <input
          ref={replaceInputRef}
          type="file"
          accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={handleReplaceFileChosen}
          className="hidden"
        />
      </div>

      {localError ? (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-[11px] text-rose-200">
          {localError}
        </div>
      ) : null}

      {/* Active Uploads Progress */}
      {uploadQueue.length > 0 ? (
        <div className="space-y-1.5">
          {uploadQueue.map((task) => (
            <div
              key={task.tempId}
              className="rounded-xl border border-amber-400/30 bg-[#090a0f] px-3 py-2"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate font-medium text-white">
                  Uploading {task.fileName} ({formatFileSize(task.fileSize)})
                </span>
                <span className="shrink-0 font-mono text-amber-300">
                  {task.progress}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  style={{ width: `${task.progress}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-amber-300 to-cyan-400 transition-all duration-150"
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Failed Uploads with Retry */}
      {failedUploads.length > 0 ? (
        <div className="space-y-1.5">
          {failedUploads.map((failed) => (
            <div
              key={failed.tempId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-[11px]"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-rose-200">
                  Failed: {failed.file.name}
                </p>
                <p className="truncate text-[10px] text-rose-300/90">
                  {failed.error}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void retryFailedUpload(failed)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/25"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  onClick={() => dismissFailedUpload(failed.tempId)}
                  aria-label="Dismiss failed upload"
                  className="rounded-lg border border-white/10 bg-white/[0.04] p-1 text-slate-300 hover:bg-white/10"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Uploaded Documents List (Compact & Scrollable) */}
      {attachments.length > 0 ? (
        <div className="perfionix-scrollbar max-h-52 space-y-2 overflow-y-auto pr-1">
          {attachments.map((att) => {
            const isMetaEditing = editingMetaId === att.id;
            const isReplacing = replacingId === att.id;

            return (
              <div
                key={att.id}
                className="rounded-xl border border-white/10 bg-[#090a0f] p-3 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-400/25 bg-cyan-400/10 text-[10px] font-bold uppercase text-cyan-200">
                      {att.file_extension}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-white">
                        {att.display_name}
                      </p>
                      <p className="truncate text-[10px] text-slate-400">
                        {att.original_filename} ·{" "}
                        {formatFileSize(att.file_size_bytes)}
                      </p>
                      {att.description ? (
                        <p className="mt-1 break-words text-[11px] text-slate-300">
                          {att.description}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onPreview(att)}
                      className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                      title="Preview Document"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    <a
                      href={att.download_url}
                      className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                      title="Download Document"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={disabled || isReplacing}
                      onClick={() => startMetaEdit(att)}
                      className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:bg-white/10 hover:text-amber-300 disabled:opacity-40"
                      title="Edit Name & Description"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={disabled || isReplacing}
                      onClick={() => triggerReplaceFor(att.id)}
                      className="rounded-lg border border-cyan-400/25 bg-cyan-400/10 p-1.5 text-cyan-200 hover:bg-cyan-400/20 disabled:opacity-40"
                      title="Replace Document File"
                    >
                      {isReplacing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={disabled || isReplacing}
                      onClick={() => setConfirmDeleteItem(att)}
                      className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                      title="Remove Attachment"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isReplacing ? (
                  <div className="mt-2">
                    <div className="flex items-center justify-between text-[10px] text-cyan-200">
                      <span>Replacing document...</span>
                      <span>{replaceProgress}%</span>
                    </div>
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        style={{ width: `${replaceProgress}%` }}
                        className="h-full bg-cyan-400 transition-all"
                      />
                    </div>
                  </div>
                ) : null}

                {isMetaEditing ? (
                  <div className="mt-2.5 space-y-2 border-t border-white/10 pt-2.5">
                    <div>
                      <label className="block text-[10px] font-medium text-slate-400">
                        Display Name *
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={metaNameDraft}
                        onChange={(e) => setMetaNameDraft(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-white/10 bg-[#0e1118] px-2.5 py-1.5 text-xs text-white focus:border-amber-300 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-400">
                        Description (Optional)
                      </label>
                      <input
                        type="text"
                        maxLength={500}
                        value={metaDescDraft}
                        onChange={(e) => setMetaDescDraft(e.target.value)}
                        placeholder="Brief guidance or contents note..."
                        className="mt-1 w-full rounded-lg border border-white/10 bg-[#0e1118] px-2.5 py-1.5 text-xs text-white focus:border-amber-300 focus:outline-none"
                      />
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingMetaId(null)}
                        disabled={savingMetaId === att.id}
                        className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveMetaEdit(att.id)}
                        disabled={savingMetaId === att.id}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                      >
                        {savingMetaId === att.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Confirmation Popup before deleting attachment */}
      {confirmDeleteItem ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm attachment removal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#0e1118] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-300">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Remove Attachment?
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    This will permanently delete the file from storage.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-slate-200">
              <p className="font-semibold">{confirmDeleteItem.display_name}</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {confirmDeleteItem.original_filename} ·{" "}
                {formatFileSize(confirmDeleteItem.file_size_bytes)}
              </p>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setConfirmDeleteItem(null)}
                className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => void confirmDeleteAttachment()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
              >
                {deletingId ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Remove Document</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
