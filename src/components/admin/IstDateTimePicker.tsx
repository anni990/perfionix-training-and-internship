"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  X,
} from "lucide-react";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAY_LABELS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const QUICK_MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

export function getNowIstParts(): {
  year: number;
  month: number;
  day: number;
  hour24: number;
  minute: number;
  dateStr: string;
  timeStr: string;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") map[part.type] = part.value;
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour24 = Number(map.hour === "24" ? "00" : map.hour);
  const minute = Number(map.minute);

  return {
    year,
    month,
    day,
    hour24,
    minute,
    dateStr: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    timeStr: `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

export function formatYmdToDdMmYyyy(ymd: string): string {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function format24hTo12hAmPm(time24: string): string {
  const match = time24.match(/^(\d{2}):(\d{2})$/);
  if (!match) return "";
  const h = Number(match[1]);
  const m = match[2];
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${m} ${period}`;
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function weekdayMondayFirst(year: number, month1Based: number, day: number): number {
  const jsDay = new Date(Date.UTC(year, month1Based - 1, day)).getUTCDay();
  return (jsDay + 6) % 7; // 0 = Monday ... 6 = Sunday
}

interface IstDatePickerProps {
  value: string; // YYYY-MM-DD or ""
  onChange: (nextYmd: string) => void;
  placeholder?: string;
  allowPast?: boolean;
  disabled?: boolean;
  clearable?: boolean;
}

export function IstDatePicker({
  value,
  onChange,
  placeholder = "DD/MM/YYYY",
  allowPast = false,
  disabled = false,
  clearable = true,
}: IstDatePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const today = useMemo(() => getNowIstParts(), []);

  const initialParts = useMemo(() => {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      return { year: Number(match[1]), month: Number(match[2]) };
    }
    return { year: today.year, month: today.month };
  }, [value, today.year, today.month]);

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);

  useEffect(() => {
    if (open) {
      setViewYear(initialParts.year);
      setViewMonth(initialParts.month);
    }
  }, [open, initialParts.year, initialParts.month]);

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

  const years = useMemo(() => {
    const start = Math.min(today.year - 1, initialParts.year);
    const end = Math.max(today.year + 5, initialParts.year + 1);
    const arr: number[] = [];
    for (let y = start; y <= end; y += 1) arr.push(y);
    return arr;
  }, [today.year, initialParts.year]);

  const calendarCells = useMemo(() => {
    const total = daysInMonth(viewYear, viewMonth);
    const leadingBlanks = weekdayMondayFirst(viewYear, viewMonth, 1);
    const cells: Array<{ day: number; ymd: string; isPast: boolean } | null> = [];
    for (let i = 0; i < leadingBlanks; i += 1) cells.push(null);
    for (let d = 1; d <= total; d += 1) {
      const ymd = `${String(viewYear).padStart(4, "0")}-${String(viewMonth).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const isPast = !allowPast && ymd < today.dateStr;
      cells.push({ day: d, ymd, isPast });
    }
    return cells;
  }, [viewYear, viewMonth, allowPast, today.dateStr]);

  const shiftMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setViewMonth(m);
    setViewYear(y);
  };

  const formattedDisplay = formatYmdToDdMmYyyy(value);

  return (
    <div ref={rootRef} className="relative">
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-left text-xs text-white transition hover:border-amber-300/60 focus:border-amber-300 focus:outline-none disabled:opacity-50"
        >
          <span className="flex min-w-0 items-center gap-2">
            <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className={formattedDisplay ? "font-medium text-white" : "text-slate-500"}>
              {formattedDisplay || placeholder}
            </span>
          </span>
        </button>
        {clearable && value && !disabled ? (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Clear date"
            className="rounded-lg border border-white/10 bg-white/[0.04] p-2 text-slate-400 hover:bg-white/10 hover:text-white"
            title="Clear date"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/15 bg-[#0e1118] p-3.5 shadow-2xl">
          <div className="flex items-center justify-between gap-1.5 border-b border-white/10 pb-2.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <div className="flex items-center gap-1.5">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                aria-label="Select month"
                className="rounded-lg border border-white/10 bg-[#090a0f] px-2 py-1 text-xs font-semibold text-white focus:border-amber-300 focus:outline-none"
              >
                {MONTH_NAMES.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>
                    {mName}
                  </option>
                ))}
              </select>

              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                aria-label="Select year"
                className="rounded-lg border border-white/10 bg-[#090a0f] px-2 py-1 text-xs font-semibold text-white focus:border-amber-300 focus:outline-none"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2.5 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {WEEKDAY_LABELS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`blank-${idx}`} className="h-8" />;
              }
              const isSelected = value === cell.ymd;
              const isToday = cell.ymd === today.dateStr;
              return (
                <button
                  key={cell.ymd}
                  type="button"
                  disabled={cell.isPast}
                  onClick={() => {
                    onChange(cell.ymd);
                    setOpen(false);
                  }}
                  className={`flex h-8 w-full items-center justify-center rounded-lg text-xs font-medium transition ${
                    isSelected
                      ? "bg-amber-400 font-bold text-slate-950 shadow-sm"
                      : cell.isPast
                        ? "cursor-not-allowed text-slate-600 opacity-50"
                        : isToday
                          ? "border border-cyan-400/50 bg-cyan-400/10 text-cyan-200 hover:bg-cyan-400/20"
                          : "text-slate-200 hover:bg-white/10"
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                onChange(today.dateStr);
                setOpen(false);
              }}
              className="font-semibold text-cyan-300 hover:text-cyan-200"
            >
              Today (IST)
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface IstTimePickerProps {
  value: string; // HH:mm (24h) or ""
  onChange: (nextTime24: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

export function IstTimePicker({
  value,
  onChange,
  placeholder = "hh:mm AM/PM",
  disabled = false,
}: IstTimePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const parsedInitial = useMemo(() => {
    const match = value.match(/^(\d{2}):(\d{2})$/);
    if (!match) {
      return { hour12: 6, minute: 0, period: "PM" as "AM" | "PM" };
    }
    const h24 = Number(match[1]);
    const minute = Number(match[2]);
    const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
    const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return { hour12, minute, period };
  }, [value]);

  const [draftHour, setDraftHour] = useState(parsedInitial.hour12);
  const [draftMinute, setDraftMinute] = useState(parsedInitial.minute);
  const [draftPeriod, setDraftPeriod] = useState<"AM" | "PM">(parsedInitial.period);

  useEffect(() => {
    if (open) {
      setDraftHour(parsedInitial.hour12);
      setDraftMinute(parsedInitial.minute);
      setDraftPeriod(parsedInitial.period);
    }
  }, [open, parsedInitial]);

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

  const confirmTime = () => {
    let h24 = draftHour % 12;
    if (draftPeriod === "PM") h24 += 12;
    const formatted = `${String(h24).padStart(2, "0")}:${String(draftMinute).padStart(2, "0")}`;
    onChange(formatted);
    setOpen(false);
  };

  const formattedDisplay = format24hTo12hAmPm(value);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-left text-xs text-white transition hover:border-amber-300/60 focus:border-amber-300 focus:outline-none disabled:opacity-50"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Clock className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span className={formattedDisplay ? "font-medium text-white" : "text-slate-500"}>
            {formattedDisplay || placeholder}
          </span>
        </span>
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/15 bg-[#0e1118] p-3.5 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="text-xs font-semibold text-white">
              Select Time (IST)
            </span>
            <div className="flex rounded-lg border border-white/10 bg-[#090a0f] p-0.5 text-[11px] font-bold">
              {(["AM", "PM"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setDraftPeriod(p)}
                  className={`rounded-md px-2.5 py-1 transition ${
                    draftPeriod === p
                      ? "bg-amber-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-white/10 bg-[#090a0f] px-3 py-2 text-center">
            <span className="font-mono text-lg font-bold tracking-wider text-amber-300">
              {String(draftHour).padStart(2, "0")}:{String(draftMinute).padStart(2, "0")}{" "}
              {draftPeriod}
            </span>
            <span className="ml-2 text-[10px] font-semibold text-cyan-300">IST</span>
          </div>

          <div className="mt-3">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Hour
            </p>
            <div className="grid grid-cols-6 gap-1">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setDraftHour(h)}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    draftHour === h
                      ? "bg-amber-400 text-slate-950"
                      : "border border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/10"
                  }`}
                >
                  {String(h).padStart(2, "0")}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Minute
              </p>
              <select
                value={draftMinute}
                onChange={(e) => setDraftMinute(Number(e.target.value))}
                aria-label="Exact minute"
                className="rounded-md border border-white/10 bg-[#090a0f] px-1.5 py-0.5 text-[11px] text-slate-200 focus:border-amber-300 focus:outline-none"
              >
                {Array.from({ length: 60 }, (_, m) => (
                  <option key={m} value={m}>
                    {String(m).padStart(2, "0")} min
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-6 gap-1">
              {QUICK_MINUTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDraftMinute(m)}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    draftMinute === m
                      ? "bg-cyan-400 text-slate-950"
                      : "border border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/10"
                  }`}
                >
                  {String(m).padStart(2, "0")}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 flex items-center justify-end gap-2 border-t border-white/10 pt-2.5">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmTime}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Confirm</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface IstDateTimePickerProps {
  value: string; // "YYYY-MM-DDTHH:mm" or ""
  onChange: (nextValue: string) => void;
  allowPast?: boolean;
  disabled?: boolean;
}

export function IstDateTimePicker({
  value,
  onChange,
  allowPast = false,
  disabled = false,
}: IstDateTimePickerProps) {
  const [datePart, timePart] = value ? value.split("T") : ["", ""];
  const nowIst = useMemo(() => getNowIstParts(), []);

  const handleDateChange = (nextDate: string) => {
    if (!nextDate) {
      onChange("");
      return;
    }
    const nextTime = timePart && /^\d{2}:\d{2}$/.test(timePart) ? timePart : "23:59";
    onChange(`${nextDate}T${nextTime}`);
  };

  const handleTimeChange = (nextTime: string) => {
    const nextDate = datePart && /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? datePart : nowIst.dateStr;
    onChange(`${nextDate}T${nextTime}`);
  };

  const isPastSelected = useMemo(() => {
    if (allowPast || !value) return false;
    const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/);
    if (!match) return false;
    return `${match[1]}T${match[2]}` <= `${nowIst.dateStr}T${nowIst.timeStr}`;
  }, [allowPast, value, nowIst.dateStr, nowIst.timeStr]);

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <IstDatePicker
          value={datePart || ""}
          onChange={handleDateChange}
          placeholder="DD/MM/YYYY"
          allowPast={allowPast}
          disabled={disabled}
          clearable={true}
        />
        <IstTimePicker
          value={timePart || ""}
          onChange={handleTimeChange}
          placeholder="hh:mm AM/PM"
          disabled={disabled}
        />
      </div>
      {isPastSelected ? (
        <p className="text-[11px] font-medium text-rose-300">
          Selected date/time is in the past (IST). Choose a future slot.
        </p>
      ) : null}
    </div>
  );
}
