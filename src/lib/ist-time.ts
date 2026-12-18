export function formatIsoToIstInputValue(
  input: Date | string | null | undefined
): string {
  if (!input) return "";
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }

  const hour = map.hour === "24" ? "00" : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
}

export function parseIstInputToDate(istDatetimeLocal: string): Date | null {
  const clean = istDatetimeLocal.trim();
  if (!clean) return null;

  // Reject impossible calendar dates (e.g. 2027-02-30) when formatted as YYYY-MM-DDTHH:mm
  const localMatch = clean.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
  );
  if (localMatch) {
    const year = Number(localMatch[1]);
    const month = Number(localMatch[2]);
    const day = Number(localMatch[3]);
    const hour = Number(localMatch[4]);
    const minute = Number(localMatch[5]);
    const second = Number(localMatch[6] ?? "0");
    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return null;
    }
    const utcCheck = new Date(Date.UTC(year, month - 1, day));
    if (
      utcCheck.getUTCFullYear() !== year ||
      utcCheck.getUTCMonth() + 1 !== month ||
      utcCheck.getUTCDate() !== day
    ) {
      return null;
    }
  }

  // Treat YYYY-MM-DDTHH:mm explicitly as Indian Standard Time (+05:30).
  const normalized = clean.length === 16 ? `${clean}:00` : clean;
  const withOffset = /[zZ]|[+-]\d{2}:\d{2}$/.test(normalized)
    ? normalized
    : `${normalized}+05:30`;
  const parsed = new Date(withOffset);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatIsoToIstDdMmYyyy(
  input: Date | string | null | undefined
): string {
  const val = formatIsoToIstInputValue(input);
  if (!val) return "";
  const [datePart] = val.split("T");
  const [y, m, d] = datePart.split("-");
  return `${d}/${m}/${y}`;
}

export function formatIsoToIst12HourTime(
  input: Date | string | null | undefined
): string {
  const val = formatIsoToIstInputValue(input);
  if (!val) return "";
  const [, timePart] = val.split("T");
  const [hhStr, mmStr] = timePart.split(":");
  const hh = Number(hhStr);
  const period = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${String(h12).padStart(2, "0")}:${mmStr} ${period}`;
}

export function formatDateToIstDisplay(
  input: Date | string | null | undefined
): string | null {
  if (!input) return null;
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;

  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  return `${formatted} IST`;
}
