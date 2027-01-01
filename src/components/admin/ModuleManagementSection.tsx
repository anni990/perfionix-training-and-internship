"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { ModuleResourcesEditor } from "@/components/admin/ModuleResourcesEditor";
import type {
  ModulePracticeQuestion,
  ModuleReferenceResource,
  ModuleSubtopicResource,
} from "@/lib/training-modules";

export interface DynamicTrainingModule {
  id: string;
  name: string;
  description: string;
  details: string;
  sort_order: number;
  assignments_count: number;
  submissions_count: number;
  doubts_count: number;
  subtopics?: ModuleSubtopicResource[];
  reference_materials?: ModuleReferenceResource[];
  practice_questions?: ModulePracticeQuestion[];
  created_at: string;
  updated_at: string;
}

interface ModuleManagementSectionProps {
  modules: DynamicTrainingModule[];
  onRefresh: () => Promise<void>;
  onBroadcast: () => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function ModuleManagementSection({
  modules,
  onRefresh,
  onBroadcast,
  onNotice,
  onError,
}: ModuleManagementSectionProps) {
  const [nameInput, setNameInput] = useState("");
  const [descInput, setDescInput] = useState("");
  const [detailsInput, setDetailsInput] = useState("");
  const [subtopicsInput, setSubtopicsInput] = useState<ModuleSubtopicResource[]>([]);
  const [refsInput, setRefsInput] = useState<ModuleReferenceResource[]>([]);
  const [practiceQuestionsInput, setPracticeQuestionsInput] = useState<ModulePracticeQuestion[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editDetails, setEditDetails] = useState("");
  const [editSubtopics, setEditSubtopics] = useState<ModuleSubtopicResource[]>([]);
  const [editRefs, setEditRefs] = useState<ModuleReferenceResource[]>([]);
  const [editPracticeQuestions, setEditPracticeQuestions] = useState<ModulePracticeQuestion[]>([]);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeleteMod, setConfirmDeleteMod] =
    useState<DynamicTrainingModule | null>(null);

  const handleAddModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey("add-module");
    onError("");
    onNotice("");

    try {
      const res = await fetch("/api/admin/training/modules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          name: nameInput.trim(),
          description: descInput.trim(),
          details: detailsInput.trim(),
          subtopics: subtopicsInput,
          reference_materials: refsInput,
          practice_questions: practiceQuestionsInput,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Unable to create module.");
      }

      setNameInput("");
      setDescInput("");
      setDetailsInput("");
      setSubtopicsInput([]);
      setRefsInput([]);
      setPracticeQuestionsInput([]);
      onNotice(`Module "${body.module?.name}" added successfully.`);
      onBroadcast();
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to create module.");
    } finally {
      setBusyKey(null);
    }
  };

  const startEdit = (mod: DynamicTrainingModule) => {
    setEditingId(mod.id);
    setEditName(mod.name);
    setEditDesc(mod.description);
    setEditDetails(mod.details);
    setEditSubtopics(mod.subtopics ?? []);
    setEditRefs(mod.reference_materials ?? []);
    setEditPracticeQuestions(mod.practice_questions ?? []);
    onError("");
  };

  const handleSaveEdit = async (modId: string) => {
    if (busyKey) return;
    setBusyKey(`edit-mod-${modId}`);
    onError("");
    onNotice("");

    try {
      const res = await fetch(`/api/admin/training/modules/${modId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          name: editName.trim(),
          description: editDesc.trim(),
          details: editDetails.trim(),
          subtopics: editSubtopics,
          reference_materials: editRefs,
          practice_questions: editPracticeQuestions,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Unable to update module.");
      }

      setEditingId(null);
      onNotice(`Module "${body.module?.name}" updated and synced.`);
      onBroadcast();
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to update module.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleReorder = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (
      busyKey ||
      targetIndex < 0 ||
      targetIndex >= modules.length
    ) {
      return;
    }

    const nextList = [...modules];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIndex, 0, moved);

    setBusyKey("reorder-modules");
    onError("");
    onNotice("");

    try {
      const res = await fetch("/api/admin/training/modules/reorder", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          orderedIds: nextList.map((m) => m.id),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Failed to reorder modules.");
      }
      onNotice("Module sequence updated.");
      onBroadcast();
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Reorder failed.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteMod || busyKey) return;
    const mod = confirmDeleteMod;
    setBusyKey(`del-mod-${mod.id}`);
    onError("");
    onNotice("");

    try {
      const res = await fetch(`/api/admin/training/modules/${mod.id}`, {
        method: "DELETE",
        cache: "no-store",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "Unable to delete module.");
      }

      setConfirmDeleteMod(null);
      if (editingId === mod.id) setEditingId(null);
      onNotice(`Module "${mod.name}" deleted.`);
      onBroadcast();
      await onRefresh();
    } catch (err) {
      setConfirmDeleteMod(null);
      onError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
      {/* Add Module Form */}
      <form
        onSubmit={handleAddModule}
        className="space-y-4 rounded-2xl border border-white/10 bg-[#0e1118] p-5 lg:col-span-5"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Layers className="h-4 w-4 text-amber-300" />
          <span>Add New Training Module</span>
        </div>
        <p className="text-xs text-slate-400">
          Modules created here immediately appear in Create/Edit Assignment dropdowns
          and synchronize with Student Dashboards.
        </p>

        <div>
          <label className="block text-xs font-medium text-slate-300">
            Module Name *
          </label>
          <input
            type="text"
            required
            minLength={2}
            maxLength={100}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="e.g. Reinforcement Learning & Agents"
            className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300">
            Short Description
          </label>
          <input
            type="text"
            maxLength={500}
            value={descInput}
            onChange={(e) => setDescInput(e.target.value)}
            placeholder="Brief module overview shown to admins & students"
            className="mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300">
            Curriculum Details (Optional)
          </label>
          <textarea
            rows={3}
            maxLength={2000}
            value={detailsInput}
            onChange={(e) => setDetailsInput(e.target.value)}
            placeholder="Topics covered, frameworks, and key outcomes..."
            className="perfionix-scrollbar mt-1 w-full rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none"
          />
        </div>

        <ModuleResourcesEditor
          subtopics={subtopicsInput}
          referenceMaterials={refsInput}
          practiceQuestions={practiceQuestionsInput}
          onChangeSubtopics={setSubtopicsInput}
          onChangeReferenceMaterials={setRefsInput}
          onChangePracticeQuestions={setPracticeQuestionsInput}
          onUploadError={onError}
          disabled={busyKey === "add-module"}
        />

        <button
          type="submit"
          disabled={busyKey === "add-module"}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
        >
          {busyKey === "add-module" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          <span>Add Module</span>
        </button>
      </form>

      {/* Dynamic Modules List & Reorder/Edit/Delete */}
      <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-5 lg:col-span-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <h2 className="text-sm font-bold text-white">
              Manage Modules ({modules.length})
            </h2>
            <p className="text-[11px] text-slate-400">
              Reorder sequence or rename modules safely without losing existing assignments or student submissions.
            </p>
          </div>
        </div>

        <div className="perfionix-scrollbar max-h-[540px] space-y-3 overflow-y-auto pr-1">
          {[...modules].reverse().map((mod, displayIndex) => {
            const index = modules.length - 1 - displayIndex;
            const isEditing = editingId === mod.id;
            const hasLinkedData =
              mod.assignments_count > 0 ||
              mod.submissions_count > 0 ||
              mod.doubts_count > 0;

            return (
              <div
                key={mod.id}
                className="rounded-xl border border-white/10 bg-[#090a0f] p-4"
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-300">
                        Edit Module #{index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-300">
                        Module Name *
                      </label>
                      <input
                        type="text"
                        minLength={2}
                        maxLength={100}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#0e1118] px-3 py-2 text-sm text-white focus:border-amber-300 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-300">
                        Description
                      </label>
                      <input
                        type="text"
                        maxLength={500}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#0e1118] px-3 py-2 text-xs text-white focus:border-amber-300 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-300">
                        Details
                      </label>
                      <textarea
                        rows={2}
                        maxLength={2000}
                        value={editDetails}
                        onChange={(e) => setEditDetails(e.target.value)}
                        className="perfionix-scrollbar mt-1 w-full rounded-xl border border-white/10 bg-[#0e1118] px-3 py-2 text-xs text-white focus:border-amber-300 focus:outline-none"
                      />
                    </div>

                    <ModuleResourcesEditor
                      subtopics={editSubtopics}
                      referenceMaterials={editRefs}
                      practiceQuestions={editPracticeQuestions}
                      onChangeSubtopics={setEditSubtopics}
                      onChangeReferenceMaterials={setEditRefs}
                      onChangePracticeQuestions={setEditPracticeQuestions}
                      onUploadError={onError}
                      disabled={busyKey === `edit-mod-${mod.id}`}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-400">
                        Renaming automatically updates all {mod.assignments_count} linked assignment(s).
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `edit-mod-${mod.id}`}
                          onClick={() => void handleSaveEdit(mod.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                        >
                          {busyKey === `edit-mod-${mod.id}` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Save className="h-3.5 w-3.5" />
                          )}
                          <span>Update Module</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                          #{index + 1}
                        </span>
                        <h3 className="break-words text-sm font-bold text-white">
                          {mod.name}
                        </h3>
                      </div>

                      {mod.description ? (
                        <p className="mt-1.5 break-words text-xs text-slate-300">
                          {mod.description}
                        </p>
                      ) : null}
                      {mod.details ? (
                        <p className="mt-1 break-words text-[11px] text-slate-400">
                          {mod.details}
                        </p>
                      ) : null}

                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-0.5 text-cyan-200">
                          Assignments: {mod.assignments_count}
                        </span>
                        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-slate-300">
                          Submissions: {mod.submissions_count}
                        </span>
                        {mod.doubts_count > 0 ? (
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-slate-300">
                            Pending Doubts: {mod.doubts_count}
                          </span>
                        ) : null}
                        {(mod.subtopics?.length ?? 0) > 0 ? (
                          <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2.5 py-0.5 text-amber-200">
                            Subtopics: {mod.subtopics?.length}
                          </span>
                        ) : null}
                        {(mod.reference_materials?.length ?? 0) > 0 ? (
                          <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-0.5 text-emerald-200">
                            References: {mod.reference_materials?.length}
                          </span>
                        ) : null}
                        {(mod.practice_questions?.length ?? 0) > 0 ? (
                          <span className="rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-0.5 text-cyan-200">
                            Questions: {mod.practice_questions?.length}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(busyKey) || displayIndex === 0}
                        onClick={() => void handleReorder(index, 1)}
                        className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:bg-white/10 disabled:opacity-30"
                        title="Move Up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          Boolean(busyKey) || displayIndex === modules.length - 1
                        }
                        onClick={() => void handleReorder(index, -1)}
                        className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:bg-white/10 disabled:opacity-30"
                        title="Move Down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => startEdit(mod)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-400/10 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/20 disabled:opacity-40"
                        title="Edit Module"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => setConfirmDeleteMod(mod)}
                        className={`rounded-lg border p-1.5 transition disabled:opacity-40 ${
                          hasLinkedData
                            ? "border-white/10 bg-white/[0.03] text-slate-500 hover:border-rose-500/30 hover:text-rose-300"
                            : "border-rose-500/30 bg-rose-950/30 text-rose-300 hover:bg-rose-500/20"
                        }`}
                        title={
                          hasLinkedData
                            ? "Contains linked assignments/submissions"
                            : "Delete Module"
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Delete Confirmation Popup */}
      {confirmDeleteMod ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm module deletion"
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-rose-500/30 bg-[#0e1118] shadow-2xl">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
              <h3 className="min-w-0 break-words text-sm font-bold text-white">
                Delete Module &ldquo;{confirmDeleteMod.name}&rdquo;?
              </h3>
              <button
                type="button"
                onClick={() => setConfirmDeleteMod(null)}
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="perfionix-scrollbar min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {confirmDeleteMod.assignments_count > 0 ||
              confirmDeleteMod.submissions_count > 0 ||
              confirmDeleteMod.doubts_count > 0 ? (
                <div className="rounded-xl border border-amber-400/35 bg-amber-400/10 p-3 text-xs text-amber-200">
                  Cannot delete this module because it currently contains{" "}
                  <strong>{confirmDeleteMod.assignments_count}</strong> active assignment(s),{" "}
                  <strong>{confirmDeleteMod.submissions_count}</strong> submission(s), and{" "}
                  <strong>{confirmDeleteMod.doubts_count}</strong> pending mentor doubt(s). Reassign or
                  remove linked items before deleting, or edit/rename the module instead.
                </div>
              ) : (
                <p className="text-xs text-slate-300">
                  This module has no assignments or student submissions and can be safely
                  deleted.
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-white/10 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteMod(null)}
                className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                Close
              </button>
              {confirmDeleteMod.assignments_count === 0 &&
              confirmDeleteMod.submissions_count === 0 &&
              confirmDeleteMod.doubts_count === 0 ? (
                <button
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={() => void handleConfirmDelete()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
                >
                  {busyKey === `del-mod-${confirmDeleteMod.id}` ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  <span>Confirm Delete</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
