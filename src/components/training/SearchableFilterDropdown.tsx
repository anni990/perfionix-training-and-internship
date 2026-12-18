"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import { buildCompactPagination } from "@/components/training/PaginatedAssignmentDropdown";

export interface SearchableFilterOption {
  id: string;
  label: string;
  sublabel?: string;
  badge?: string;
  searchText: string;
}

interface SearchableFilterDropdownProps {
  label: string;
  allLabel: string;
  options: SearchableFilterOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  searchPlaceholder?: string;
  nounPlural?: string;
  pageSize?: number;
}

export function SearchableFilterDropdown({
  label,
  allLabel,
  options,
  selectedId,
  onSelect,
  searchPlaceholder = "Search...",
  nounPlural = "items",
  pageSize = 5,
}: SearchableFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.searchText.toLowerCase().includes(q));
  }, [options, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const paged = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  const pages = useMemo(
    () => buildCompactPagination(totalPages, currentPage),
    [totalPages, currentPage]
  );

  const selectedOption = useMemo(
    () =>
      selectedId === "ALL"
        ? null
        : options.find((o) => o.id === selectedId) ?? null,
    [options, selectedId]
  );

  const rangeStart =
    filtered.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeEnd = Math.min(currentPage * pageSize, filtered.length);

  return (
    <div ref={containerRef} className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
          {label}
        </span>
        <span className="text-[10px] font-medium text-slate-400">
          {options.length} {nounPlural}
        </span>
      </div>

      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((p) => !p)}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-[#090a0f] px-3 py-2 text-left transition ${
          open
            ? "border-amber-400/70 ring-1 ring-amber-400/25"
            : "border-white/10 hover:border-white/25"
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-xs font-semibold text-white">
              {selectedOption ? selectedOption.label : allLabel}
            </span>
            {selectedOption?.badge ? (
              <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
                {selectedOption.badge}
              </span>
            ) : null}
          </div>
          {selectedOption?.sublabel ? (
            <p className="truncate text-[10px] text-slate-400">
              {selectedOption.sublabel}
            </p>
          ) : null}
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-amber-300 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open ? (
        <div className="rounded-xl border border-white/15 bg-[#0b0e15] shadow-xl overflow-hidden">
          <div className="border-b border-white/10 p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                className="w-full rounded-lg border border-white/10 bg-[#07080d] py-1.5 pl-8 pr-7 text-xs text-white placeholder-slate-500 focus:border-amber-400/60 focus:outline-none"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="border-b border-white/10 p-1.5">
            <button
              type="button"
              onClick={() => {
                onSelect("ALL");
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                selectedId === "ALL"
                  ? "border border-amber-400/45 bg-amber-400/15 font-semibold text-amber-200"
                  : "text-slate-200 hover:bg-white/[0.05]"
              }`}
            >
              <span>{allLabel}</span>
              {selectedId === "ALL" ? (
                <Check className="h-3.5 w-3.5 text-amber-300" />
              ) : null}
            </button>
          </div>

          <div className="perfionix-scrollbar max-h-56 overflow-y-auto p-1.5 space-y-1">
            {paged.length === 0 ? (
              <p className="py-5 text-center text-[11px] text-slate-400">
                No matching {nounPlural}.
              </p>
            ) : (
              paged.map((opt) => {
                const isSelected = opt.id === selectedId;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onSelect(opt.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                      isSelected
                        ? "border border-amber-400/45 bg-amber-400/15"
                        : "border border-transparent hover:bg-white/[0.05]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`truncate text-xs font-semibold ${
                            isSelected ? "text-amber-200" : "text-white"
                          }`}
                        >
                          {opt.label}
                        </span>
                        {opt.badge ? (
                          <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-cyan-200">
                            {opt.badge}
                          </span>
                        ) : null}
                      </div>
                      {opt.sublabel ? (
                        <p className="mt-0.5 truncate text-[10px] text-slate-400">
                          {opt.sublabel}
                        </p>
                      ) : null}
                    </div>
                    {isSelected ? (
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#090b10] px-2.5 py-2">
            <span className="text-[10px] text-slate-400">
              {filtered.length === 0
                ? `0 of 0 ${nounPlural}`
                : `Showing ${rangeStart}–${rangeEnd} of ${filtered.length}`}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-white/10 bg-white/[0.04] p-1 text-slate-200 hover:border-amber-400/40 disabled:opacity-40"
                aria-label="Previous dropdown page"
              >
                <ChevronLeft className="h-3 w-3" />
              </button>
              {pages.map((p, i) =>
                p === "ellipsis" ? (
                  <span key={`de-${i}`} className="px-1 text-[10px] text-slate-500">
                    …
                  </span>
                ) : (
                  <button
                    key={`dp-${p}`}
                    type="button"
                    onClick={() => setPage(p)}
                    className={`min-w-[22px] rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                      p === currentPage
                        ? "bg-amber-400 text-slate-950"
                        : "border border-white/10 text-slate-300 hover:border-amber-400/40"
                    }`}
                  >
                    {p}
                  </button>
                )
              )}
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-md border border-white/10 bg-white/[0.04] p-1 text-slate-200 hover:border-amber-400/40 disabled:opacity-40"
                aria-label="Next dropdown page"
              >
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
