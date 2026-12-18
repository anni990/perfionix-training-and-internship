"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  History,
  Search,
  X,
} from "lucide-react";
import { buildCompactPagination } from "@/components/training/PaginatedAssignmentDropdown";

export interface DoubtHistoryDropdownItem {
  id: string;
  title: string;
  studentName?: string;
  enrollmentId?: string;
  moduleName: string;
  batchName?: string;
  submittedDateLabel: string;
  status: "PENDING" | "RESOLVED";
  repliesCount: number;
  searchText: string;
}

interface PaginatedDoubtHistoryDropdownProps {
  label?: string;
  doubts: DoubtHistoryDropdownItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  showStudentMeta?: boolean;
  emptyText?: string;
}

const DOUBTS_HISTORY_PAGE_SIZE = 5;

export function PaginatedDoubtHistoryDropdown({
  label = "Select Doubt History",
  doubts,
  selectedId,
  onSelect,
  showStudentMeta = false,
  emptyText = "No doubt history records available.",
}: PaginatedDoubtHistoryDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  const filteredDoubts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return doubts;
    return doubts.filter((d) => d.searchText.toLowerCase().includes(q));
  }, [doubts, query]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredDoubts.length / DOUBTS_HISTORY_PAGE_SIZE)
  );
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const pagedDoubts = useMemo(() => {
    const start = (currentPage - 1) * DOUBTS_HISTORY_PAGE_SIZE;
    return filteredDoubts.slice(start, start + DOUBTS_HISTORY_PAGE_SIZE);
  }, [filteredDoubts, currentPage]);

  const pageNumbers = useMemo(
    () => buildCompactPagination(totalPages, currentPage),
    [totalPages, currentPage]
  );

  const selectedDoubt = useMemo(
    () => doubts.find((d) => d.id === selectedId) ?? doubts[0] ?? null,
    [doubts, selectedId]
  );

  const rangeStart =
    filteredDoubts.length === 0
      ? 0
      : (currentPage - 1) * DOUBTS_HISTORY_PAGE_SIZE + 1;
  const rangeEnd = Math.min(
    currentPage * DOUBTS_HISTORY_PAGE_SIZE,
    filteredDoubts.length
  );

  return (
    <div ref={containerRef} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
          <History className="h-3.5 w-3.5" />
          <span>{label}</span>
        </label>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
          {doubts.length} {doubts.length === 1 ? "doubt" : "doubts"}
        </span>
      </div>

      {/* Trigger */}
      <button
        type="button"
        disabled={doubts.length === 0}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border bg-[#090a0f] px-3.5 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
          open
            ? "border-amber-400/70 ring-1 ring-amber-400/25"
            : "border-white/10 hover:border-white/25"
        }`}
      >
        <div className="min-w-0 flex-1">
          {selectedDoubt ? (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-semibold text-white">
                  {selectedDoubt.title}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    selectedDoubt.status === "RESOLVED"
                      ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                      : "border-orange-400/40 bg-orange-500/15 text-orange-300"
                  }`}
                >
                  {selectedDoubt.status === "RESOLVED" ? "Resolved" : "Pending"}
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-400">
                {showStudentMeta && selectedDoubt.studentName
                  ? `${selectedDoubt.studentName} · `
                  : ""}
                {selectedDoubt.moduleName}
                {selectedDoubt.batchName ? ` · ${selectedDoubt.batchName}` : ""} ·{" "}
                {selectedDoubt.submittedDateLabel} · {selectedDoubt.repliesCount}{" "}
                {selectedDoubt.repliesCount === 1 ? "reply" : "replies"}
              </p>
            </div>
          ) : (
            <span className="text-xs text-slate-400">{emptyText}</span>
          )}
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
            open ? "rotate-180 text-amber-300" : ""
          }`}
        />
      </button>

      {/* Expandable inline selection panel (non-overlapping, pushes cards downward) */}
      {open && doubts.length > 0 ? (
        <div className="flex flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#090a0f] shadow-xl">
          {/* Search input */}
          <div className="border-b border-white/10 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={
                  showStudentMeta
                    ? "Search by student name, title, module, batch, or status..."
                    : "Search by doubt title, module, or status..."
                }
                className="w-full rounded-xl border border-white/15 bg-[#0e1118] py-2 pl-9 pr-9 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setPage(1);
                  }}
                  aria-label="Clear doubt search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          {/* Scrollable Doubt History rows (max 5 per page) */}
          <div
            role="listbox"
            aria-label={label}
            className="perfionix-scrollbar max-h-72 space-y-1 overflow-y-auto overflow-x-hidden p-2"
          >
            {pagedDoubts.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No doubts match &ldquo;{query}&rdquo;.
              </p>
            ) : (
              pagedDoubts.map((d) => {
                const isSelected = selectedDoubt?.id === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onSelect(d.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                      isSelected
                        ? "border border-amber-400/40 bg-amber-400/15 text-white"
                        : "border border-transparent text-slate-200 hover:bg-white/[0.05]"
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {showStudentMeta && d.studentName ? (
                          <span className="text-xs font-bold text-cyan-200">
                            {d.studentName}
                          </span>
                        ) : null}
                        <span className="truncate text-xs font-semibold text-white">
                          {d.title}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            d.status === "RESOLVED"
                              ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                              : "border-orange-400/40 bg-orange-500/15 text-orange-300"
                          }`}
                        >
                          {d.status === "RESOLVED" ? "Resolved" : "Pending"}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-slate-400">
                        {d.moduleName}
                        {d.batchName ? ` · ${d.batchName}` : ""} ·{" "}
                        {d.submittedDateLabel} · {d.repliesCount}{" "}
                        {d.repliesCount === 1 ? "reply" : "replies"}
                      </p>
                    </div>
                    {isSelected ? (
                      <Check className="h-4 w-4 shrink-0 text-amber-300" />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>

          {/* Fixed Footer Pagination (5 per page) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0e1118]/90 px-3 py-2.5 text-[11px]">
            <span className="text-slate-400">
              Showing {rangeStart}–{rangeEnd} of {filteredDoubts.length} doubts
            </span>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3 w-3" />
                <span>Previous</span>
              </button>

              {pageNumbers.map((entry, idx) =>
                entry === "ellipsis" ? (
                  <span
                    key={`dh-ellipsis-${idx}`}
                    className="px-1 text-slate-500"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => setPage(entry)}
                    className={`min-w-[26px] rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                      entry === currentPage
                        ? "border-amber-400 bg-amber-400 text-slate-950"
                        : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                    }`}
                  >
                    {entry}
                  </button>
                )
              )}

              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
