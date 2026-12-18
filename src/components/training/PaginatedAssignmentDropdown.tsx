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

export function buildCompactPagination(
  totalPages: number,
  currentPage: number
): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  if (currentPage > 3) {
    pages.push("ellipsis");
  }
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  if (currentPage < totalPages - 2) {
    pages.push("ellipsis");
  }
  pages.push(totalPages);
  return pages;
}

export interface AssignmentDropdownOption {
  id: string;
  title: string;
  subtitle: string;
  searchText: string;
}

interface PaginatedAssignmentDropdownProps {
  label: string;
  items: AssignmentDropdownOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  triggerSubtitle?: string;
  searchPlaceholder?: string;
  emptyLabel?: string;
  containerClassName?: string;
}

const ITEMS_PER_PAGE = 5;

export function PaginatedAssignmentDropdown({
  label,
  items,
  selectedId,
  onSelect,
  triggerSubtitle,
  searchPlaceholder = "Search by assignment title or module...",
  emptyLabel = "No assignments published yet",
  containerClassName = "rounded-2xl border border-white/10 bg-[#0e1118] p-4",
}: PaginatedAssignmentDropdownProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const selectedItem = useMemo(() => {
    if (items.length === 0) return null;
    return items.find((i) => i.id === selectedId) ?? items[0];
  }, [items, selectedId]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.searchText.toLowerCase().includes(q));
  }, [items, searchQuery]);

  const totalFiltered = filteredItems.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);

  const pagedItems = useMemo(() => {
    const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredItems.slice(startIdx, startIdx + ITEMS_PER_PAGE);
  }, [filteredItems, safePage]);

  const rangeStart =
    totalFiltered === 0 ? 0 : (safePage - 1) * ITEMS_PER_PAGE + 1;
  const rangeEnd = Math.min(totalFiltered, safePage * ITEMS_PER_PAGE);

  const paginationButtons = useMemo(
    () => buildCompactPagination(totalPages, safePage),
    [totalPages, safePage]
  );

  const handleToggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next && !searchQuery.trim() && selectedItem) {
        const selectedIdx = items.findIndex((i) => i.id === selectedItem.id);
        if (selectedIdx >= 0) {
          setPage(Math.floor(selectedIdx / ITEMS_PER_PAGE) + 1);
        } else {
          setPage(1);
        }
      }
      return next;
    });
  };

  return (
    <div className={containerClassName}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-semibold uppercase tracking-wider text-amber-300">
          {label}
        </label>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
          {items.length} published
        </span>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-[#090a0f] px-3.5 py-2.5 text-sm text-slate-400">
          {emptyLabel}
        </div>
      ) : (
        <div ref={rootRef} className="w-full space-y-2.5">
          <button
            type="button"
            aria-expanded={open}
            onClick={handleToggleOpen}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-left transition hover:border-amber-300/60 focus:border-amber-300 focus:outline-none"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                {selectedItem?.title}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-slate-400">
                {triggerSubtitle || selectedItem?.subtitle}
              </p>
            </div>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                open ? "rotate-180 text-amber-300" : ""
              }`}
            />
          </button>

          {open ? (
            <div className="w-full overflow-hidden rounded-2xl border border-white/15 bg-[#090a0f] shadow-lg">
              {/* Fixed Search Bar */}
              <div className="border-b border-white/10 p-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder={searchPlaceholder}
                    className="w-full rounded-lg border border-white/10 bg-[#0e1118] py-2 pl-8 pr-8 text-xs text-white placeholder:text-slate-500 focus:border-amber-300 focus:outline-none"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setPage(1);
                      }}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Scrollable List (max 5 items per page) */}
              <div className="perfionix-scrollbar max-h-64 space-y-1 overflow-y-auto overflow-x-hidden p-1.5">
                {pagedItems.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-slate-400">
                    No matching assignments found.
                  </p>
                ) : (
                  pagedItems.map((item) => {
                    const isSelected = selectedItem?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelect(item.id);
                          setOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
                          isSelected
                            ? "bg-amber-400/15 text-amber-100"
                            : "text-slate-200 hover:bg-white/[0.06]"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">
                            {item.title}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-400">
                            {item.subtitle}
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

              {/* Fixed Bottom Range & Pagination Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0b0e14] px-3 py-2.5 text-[11px]">
                <span className="text-slate-400">
                  {totalFiltered === 0 ? (
                    "Showing 0 of 0 assignments"
                  ) : (
                    <>
                      Showing{" "}
                      <strong className="text-white">
                        {rangeStart}–{rangeEnd}
                      </strong>{" "}
                      of <strong className="text-white">{totalFiltered}</strong>{" "}
                      assignments
                    </>
                  )}
                </span>

                {totalFiltered > ITEMS_PER_PAGE ? (
                  <nav
                    aria-label={`${label} list pagination`}
                    className="flex flex-wrap items-center gap-1"
                  >
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      aria-label="Previous dropdown page"
                      className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#0e1118] px-2 py-1 text-slate-200 transition hover:border-amber-300/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>

                    {paginationButtons.map((btn, idx) =>
                      btn === "ellipsis" ? (
                        <span
                          key={`dd-el-${idx}`}
                          className="px-1 text-slate-500"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={btn}
                          type="button"
                          onClick={() => setPage(btn)}
                          aria-current={btn === safePage ? "page" : undefined}
                          className={`min-w-[26px] rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                            btn === safePage
                              ? "bg-amber-400 text-slate-950"
                              : "border border-white/10 bg-[#0e1118] text-slate-300 hover:border-amber-300/40 hover:text-white"
                          }`}
                        >
                          {btn}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() =>
                        setPage((p) => Math.min(totalPages, p + 1))
                      }
                      aria-label="Next dropdown page"
                      className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#0e1118] px-2 py-1 text-slate-200 transition hover:border-amber-300/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </nav>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
