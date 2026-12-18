export const TRAINING_MODULES = [
  "Python & Foundations",
  "Machine Learning (ML)",
  "Deep Learning (DL)",
  "Natural Language Processing (NLP)",
  "Generative AI (Gen AI)",
  "Capstone & MLOps",
] as const;

export const TRAINING_BROADCAST_CHANNEL = "perfionix-training-updates";

export function buildBatchVisibilityWhere(
  studentCycleId: string | null,
  fallbackLegacyCycleId?: string | null
): { OR: Array<{ cycle_id: string | null }> } {
  if (studentCycleId) {
    return {
      OR: [{ cycle_id: studentCycleId }, { cycle_id: null }],
    };
  }
  if (fallbackLegacyCycleId) {
    return {
      OR: [{ cycle_id: null }, { cycle_id: fallbackLegacyCycleId }],
    };
  }
  return {
    OR: [{ cycle_id: null }],
  };
}

export function validateGitHubUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "GitHub repository URL is required.";
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "Please enter a valid GitHub URL starting with https://github.com/.";
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return "GitHub URL must use http or https.";
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") {
    return "Please submit a valid github.com repository or pull request URL.";
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 2) {
    return "Please provide the full GitHub repository path (e.g. https://github.com/username/repo).";
  }

  return null;
}

export function validateMeetingUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "Meeting link is required.";
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "Please enter a valid meeting URL starting with https://.";
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return "Meeting URL must use http or https.";
  }

  return null;
}

/**
 * Parses an IST date ("YYYY-MM-DD") and 24-hour/AM-PM time string (e.g. "19:30" or "07:30 PM")
 * into a UTC Date representing that exact IST wall-clock time (+05:30).
 */
export function parseIstDateTimeToUtc(
  dateStr: string,
  timeStr: string
): Date | null {
  const trimmedDate = dateStr.trim();
  const trimmedTime = timeStr.trim().toUpperCase();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
    return null;
  }

  let hours = 0;
  let minutes = 0;

  const amPmMatch = trimmedTime.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  const h24Match = trimmedTime.match(/^(\d{1,2}):(\d{2})$/);

  if (amPmMatch) {
    hours = Number(amPmMatch[1]);
    minutes = Number(amPmMatch[2]);
    const period = amPmMatch[3];
    if (hours < 1 || hours > 12 || minutes > 59) return null;
    if (period === "PM" && hours !== 12) hours += 12;
    if (period === "AM" && hours === 12) hours = 0;
  } else if (h24Match) {
    hours = Number(h24Match[1]);
    minutes = Number(h24Match[2]);
    if (hours < 0 || hours > 23 || minutes > 59) return null;
  } else {
    return null;
  }

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const parsed = new Date(`${trimmedDate}T${hh}:${mm}:00+05:30`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
}

export function formatTimeDisplayIst(rawTime: string): string {
  const trimmed = rawTime.trim().toUpperCase();
  if (/^\d{1,2}:\d{2}\s*(AM|PM)$/.test(trimmed)) {
    return trimmed;
  }
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return rawTime;
  const h = Number(match[1]);
  const m = match[2];
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${m} ${period}`;
}

export function normalizeTime24Ist(rawTime: string): string {
  const trimmed = rawTime.trim().toUpperCase();
  const h24 = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (h24) {
    return `${String(Number(h24[1])).padStart(2, "0")}:${h24[2]}`;
  }
  const amPm = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (amPm) {
    let h = Number(amPm[1]);
    const m = amPm[2];
    if (amPm[3] === "PM" && h !== 12) h += 12;
    if (amPm[3] === "AM" && h === 12) h = 0;
    return `${String(h).padStart(2, "0")}:${m}`;
  }
  return rawTime.trim();
}

export function formatIstDateDdMmYyyy(dateStr: string): string {
  const trimmed = dateStr.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return trimmed;
}

export function formatIstDateLabel(dateStr: string): {
  dateLabel: string;
  dayName: string;
} {
  const d = new Date(`${dateStr.trim()}T12:00:00+05:30`);
  if (Number.isNaN(d.getTime())) {
    return { dateLabel: dateStr, dayName: "" };
  }
  return {
    dateLabel: d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    }),
    dayName: d.toLocaleDateString("en-IN", {
      weekday: "long",
      timeZone: "Asia/Kolkata",
    }),
  };
}
