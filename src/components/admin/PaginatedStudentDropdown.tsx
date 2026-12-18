"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Users,
  X,
} from "lucide-react";
import { buildCompactPagination } from "@/components/training/PaginatedAssignmentDropdown";

export interface StudentDoubtDropdownOption {
  studentId: string;
  enrollmentId?: string;
  studentName: string;
  studentEmail: string;
  cycleName: string;
  totalDoubts: number;
  pendingDoubts: number;
  resolvedDoubts: number;
}

interface PaginatedStudentDropdownProps {
  students: StudentDoubtDropdownOption[];
  selectedStudentId: string; // "ALL" or a studentId
  onSelect: (studentId: string) => void;
  totalDoubtsCount: number;
  totalPendingCount: number;
  totalResolvedCount: number;
}

const STUDENTS_DROPDOWN_PAGE_SIZE = 5;

export function PaginatedStudentDropdown({
  students,
  selectedStudentId,
  onSelect,
  totalDoubtsCount,
  totalPendingCount,
  totalResolvedCount,
}: PaginatedStudentDropdownProps) {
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

  const filteredStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) =>
      `${s.studentName} ${s.enrollmentId || ""} ${s.studentId} ${s.studentEmail} ${s.cycleName}`
        .toLowerCase()
        .includes(q)
    );
  }, [students, query]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredStudents.length / STUDENTS_DROPDOWN_PAGE_SIZE)
  );
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const pagedStudents = useMemo(() => {
    const start = (currentPage - 1) * STUDENTS_DROPDOWN_PAGE_SIZE;
    return filteredStudents.slice(start, start + STUDENTS_DROPDOWN_PAGE_SIZE);
  }, [filteredStudents, currentPage]);

  const pageNumbers = useMemo(
    () => buildCompactPagination(totalPages, currentPage),
    [totalPages, currentPage]
  );

  const selectedStudent = useMemo(
    () =>
      selectedStudentId === "ALL"
        ? null
        : students.find((s) => s.studentId === selectedStudentId) ?? null,
    [students, selectedStudentId]
  );

  const rangeStart =
    filteredStudents.length === 0
      ? 0
      : (currentPage - 1) * STUDENTS_DROPDOWN_PAGE_SIZE + 1;
  const rangeEnd = Math.min(
    currentPage * STUDENTS_DROPDOWN_PAGE_SIZE,
    filteredStudents.length
  );

  return (
    <div ref={containerRef} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold uppercase tracking-wider text-amber-300">
          Select Student
        </label>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
          {students.length} {students.length === 1 ? "student" : "students"}
        </span>
      </div>

      {/* Trigger */}
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border bg-[#090a0f] px-3.5 py-2.5 text-left transition ${
          open
            ? "border-amber-400/70 ring-1 ring-amber-400/25"
            : "border-white/10 hover:border-white/25"
        }`}
      >
        <div className="min-w-0 flex-1">
          {selectedStudent ? (
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-semibold text-white">
                  {selectedStudent.studentName}
                </span>
                <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
                  ID: {selectedStudent.enrollmentId || selectedStudent.studentId}
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-400">
                {selectedStudent.cycleName} · {selectedStudent.totalDoubts}{" "}
                {selectedStudent.totalDoubts === 1 ? "doubt" : "doubts"} (
                {selectedStudent.pendingDoubts} pending,{" "}
                {selectedStudent.resolvedDoubts} resolved)
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-amber-300" />
                <span className="text-sm font-semibold text-white">
                  All Students
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Showing doubts from all {students.length} student(s) ·{" "}
                {totalDoubtsCount} total ({totalPendingCount} pending,{" "}
                {totalResolvedCount} resolved)
              </p>
            </div>
          )}
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
            open ? "rotate-180 text-amber-300" : ""
          }`}
        />
      </button>

      {/* Expandable inline panel (pushes content downward cleanly without overlapping cards) */}
      {open ? (
        <div className="flex flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#090a0f] shadow-xl">
          {/* Fixed Search Input */}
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
                placeholder="Search by student name, enrollment ID, email, or batch..."
                className="w-full rounded-xl border border-white/15 bg-[#0e1118] py-2 pl-9 pr-9 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setPage(1);
                  }}
                  aria-label="Clear student search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          {/* All Students Option (always accessible at top) */}
          <div className="border-b border-white/10 p-2">
            <button
              type="button"
              role="option"
              aria-selected={selectedStudentId === "ALL"}
              onClick={() => {
                onSelect("ALL");
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
                selectedStudentId === "ALL"
                  ? "bg-amber-400/15 text-amber-100"
                  : "text-slate-200 hover:bg-white/[0.05]"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold">All Students</span>
                  <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-slate-300">
                    {totalDoubtsCount} doubts
                  </span>
                  <span className="rounded-full border border-orange-400/35 bg-orange-500/15 px-2 py-0.5 text-[10px] font-semibold text-orange-300">
                    {totalPendingCount} Pending
                  </span>
                  <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    {totalResolvedCount} Resolved
                  </span>
                </div>
              </div>
              {selectedStudentId === "ALL" ? (
                <Check className="h-4 w-4 shrink-0 text-amber-300" />
              ) : null}
            </button>
          </div>

          {/* Paginated Student Rows (max 5 per page, scrollable) */}
          <div
            role="listbox"
            aria-label="Students with doubts"
            className="perfionix-scrollbar max-h-72 space-y-1 overflow-y-auto overflow-x-hidden p-2"
          >
            {pagedStudents.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No students match &ldquo;{query}&rdquo;.
              </p>
            ) : (
              pagedStudents.map((s) => {
                const isSelected = selectedStudentId === s.studentId;
                return (
                  <button
                    key={s.studentId}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onSelect(s.studentId);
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
                        <span className="truncate text-xs font-bold text-white">
                          {s.studentName}
                        </span>
                        <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
                          {s.enrollmentId || s.studentId}
                        </span>
                        <span className="rounded-full border border-orange-400/35 bg-orange-500/15 px-2 py-0.5 text-[10px] font-semibold text-orange-300">
                          {s.pendingDoubts} Pending
                        </span>
                        <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          {s.resolvedDoubts} Resolved
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-slate-400">
                        {s.studentEmail} · {s.cycleName} · Total: {s.totalDoubts}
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

          {/* Fixed Pagination Bar (5 students per page) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0e1118]/90 px-3 py-2.5 text-[11px]">
            <span className="text-slate-400">
              Showing {rangeStart}–{rangeEnd} of {filteredStudents.length} students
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
                    key={`stu-ellipsis-${idx}`}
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
