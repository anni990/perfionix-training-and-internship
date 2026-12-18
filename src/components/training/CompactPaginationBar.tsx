"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { buildCompactPagination } from "@/components/training/PaginatedAssignmentDropdown";

interface CompactPaginationBarProps {
  page: number;
  totalPages: number;
  totalItems: number;
  rangeStart: number;
  rangeEnd: number;
  nounPlural?: string;
  onPageChange: (nextPage: number) => void;
}

export function CompactPaginationBar({
  page,
  totalPages,
  totalItems,
  rangeStart,
  rangeEnd,
  nounPlural = "records",
  onPageChange,
}: CompactPaginationBarProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), safeTotalPages);
  const pages = buildCompactPagination(safeTotalPages, safePage);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#090a0f]/80 px-3.5 py-2.5">
      <p className="text-[11px] font-medium text-slate-400">
        {totalItems === 0 ? (
          `Showing 0 of 0 ${nounPlural}`
        ) : (
          <>
            Showing{" "}
            <span className="font-semibold text-white">
              {rangeStart}–{rangeEnd}
            </span>{" "}
            of <span className="font-semibold text-white">{totalItems}</span>{" "}
            {nounPlural}
          </>
        )}
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-amber-400/40 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Previous</span>
        </button>

        {pages.map((item, idx) =>
          item === "ellipsis" ? (
            <span
              key={`el-${idx}`}
              className="px-1.5 text-xs font-medium text-slate-500"
            >
              …
            </span>
          ) : (
            <button
              key={`p-${item}`}
              type="button"
              onClick={() => onPageChange(item)}
              aria-current={item === safePage ? "page" : undefined}
              className={`min-w-[28px] rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                item === safePage
                  ? "bg-amber-400 text-slate-950 shadow-sm shadow-amber-400/20"
                  : "border border-white/10 bg-white/[0.03] text-slate-300 hover:border-amber-400/40 hover:text-amber-200"
              }`}
            >
              {item}
            </button>
          )
        )}

        <button
          type="button"
          disabled={safePage >= safeTotalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-amber-400/40 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span>Next</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
