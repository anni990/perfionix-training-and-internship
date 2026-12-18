import { DEFAULT_INTERNSHIP_COURSE } from "../config/program";

export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export type ImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];
export const MISSING_SCREENSHOT_ERROR =
  "Please upload your payment screenshot to continue.";
export const INVALID_SCREENSHOT_FORMAT_ERROR =
  "Invalid file format. Please upload a JPG, JPEG, PNG, or WEBP image.";
export const OVERSIZED_SCREENSHOT_ERROR =
  "Payment screenshot size must not exceed 5 MB.";
export const MISSING_UTR_ERROR =
  "UPI Transaction ID / UTR Number is required.";
export const INVALID_UTR_ERROR =
  "Enter a valid UPI Transaction ID / UTR (6–50 letters/numbers).";
export const DUPLICATE_UTR_ERROR =
  "This UPI Transaction ID / UTR has already been submitted.";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_RESUME_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;
export type ResumeMimeType = (typeof ALLOWED_RESUME_MIME_TYPES)[number];

export const DEFAULT_MAX_ASSIGNMENT_DOC_MB = 10;
export const DEFAULT_MAX_PROFILE_IMAGE_MB = 5;

export function getMaxProfileImageMb(): number {
  const raw =
    typeof process !== "undefined"
      ? Number(process.env?.MAX_PROFILE_IMAGE_MB)
      : NaN;
  if (Number.isFinite(raw) && raw >= 1 && raw <= 20) {
    return Math.floor(raw);
  }
  return DEFAULT_MAX_PROFILE_IMAGE_MB;
}

export function getMaxProfileImageBytes(): number {
  return getMaxProfileImageMb() * 1024 * 1024;
}

export const MISSING_PROFILE_IMAGE_ERROR = "Please select a profile photo to upload.";
export const INVALID_PROFILE_IMAGE_FORMAT_ERROR =
  "Invalid image format. Please upload a JPG, JPEG, PNG, or WEBP file.";

export const ACADEMIC_YEAR_OPTIONS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year / Final Year",
  "Graduate / Alumni",
  "Other",
] as const;

export function isValidAcademicYear(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return trimmed.length >= 2 && trimmed.length <= 40;
}

export function getMaxAssignmentDocMb(): number {
  const raw =
    typeof process !== "undefined"
      ? Number(process.env?.MAX_ASSIGNMENT_DOC_MB)
      : NaN;
  if (Number.isFinite(raw) && raw >= 1 && raw <= 50) {
    return Math.floor(raw);
  }
  return DEFAULT_MAX_ASSIGNMENT_DOC_MB;
}

export function getMaxAssignmentDocBytes(): number {
  return getMaxAssignmentDocMb() * 1024 * 1024;
}

export const MISSING_RESUME_ERROR = "Resume upload is required.";
export const INVALID_RESUME_FORMAT_ERROR =
  "Invalid file format. Please upload a PDF, DOC, or DOCX file.";
export const OVERSIZED_RESUME_ERROR =
  "Resume file size must not exceed 5 MB.";
export const MISSING_ASSIGNMENT_DOC_ERROR = "Please select a document file to upload.";
export const INVALID_ASSIGNMENT_DOC_FORMAT_ERROR =
  "Invalid document format. Please upload a PDF, DOC, or DOCX file.";

export const DUPLICATE_FIELD_ERRORS = {
  mobile: "This mobile number is already registered.",
  email: "This email address is already registered.",
  linkedin_url: "This LinkedIn profile is already registered.",
  github_url: "This GitHub profile is already registered.",
} as const;

export interface RegistrationPayload {
  student_name: string;
  college_name: string;
  branch: string;
  internship_course: string;
  mobile: string;
  email: string;
  linkedin_url: string;
  github_url: string;
  technical_skills: string[];
}

export type ValidationErrors = Partial<
  Record<
    | keyof RegistrationPayload
    | "academic_year"
    | "screenshot"
    | "resume"
    | "upi_utr"
    | "password"
    | "confirm_password",
    string
  >
>;

export interface PasswordEvaluation {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasDigit: boolean;
  hasSpecial: boolean;
  noWhitespace: boolean;
  isValid: boolean;
  strength: "Weak" | "Medium" | "Strong";
}

export function evaluatePasswordChecks(password: string): PasswordEvaluation {
  const minLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(password);
  const noWhitespace = password.length > 0 && !/\s/.test(password);

  const coreMetCount = [
    minLength,
    hasUppercase,
    hasLowercase,
    hasDigit,
    hasSpecial,
  ].filter(Boolean).length;

  const isValid = coreMetCount === 5 && noWhitespace;

  let strength: "Weak" | "Medium" | "Strong" = "Weak";
  if (password.length > 0 && !/\s/.test(password)) {
    if (isValid) {
      strength = "Strong";
    } else if (coreMetCount >= 3) {
      strength = "Medium";
    }
  }

  return {
    minLength,
    hasUppercase,
    hasLowercase,
    hasDigit,
    hasSpecial,
    noWhitespace,
    isValid,
    strength,
  };
}

export function validatePassword(password: string): string | null {
  if (!password) {
    return "Password is required.";
  }
  if (/\s/.test(password)) {
    return "Password must not contain spaces or whitespace.";
  }
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must include at least one uppercase letter (A-Z).";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must include at least one lowercase letter (a-z).";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must include at least one numeric digit (0-9).";
  }
  if (!/[^A-Za-z0-9\s]/.test(password)) {
    return "Password must include at least one special character (e.g. @, #, $, %, &, !).";
  }
  return null;
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string
): string | null {
  if (!confirmPassword) {
    return "Please confirm your password.";
  }
  if (confirmPassword !== password) {
    return "Passwords do not match.";
  }
  return null;
}

export function normalizeUpiUtr(raw: string | null | undefined): string | null {
  const cleaned = (raw ?? "").trim().replace(/\s+/g, "").toUpperCase();
  return cleaned.length > 0 ? cleaned : null;
}

export function validateUpiUtr(raw: string): string | null {
  const cleaned = normalizeUpiUtr(raw);
  if (!cleaned) return MISSING_UTR_ERROR;
  if (!/^[A-Z0-9_-]{6,50}$/.test(cleaned)) {
    return INVALID_UTR_ERROR;
  }
  return null;
}

export function isValidUpiUtr(raw: string): boolean {
  return validateUpiUtr(raw) === null;
}

export function normalizeMobile(raw: string): string {
  const stripped = raw.trim().replace(/[\s\-()]+/g, "");
  if (/^\+91[6-9]\d{9}$/.test(stripped)) return stripped.slice(3);
  if (/^91[6-9]\d{9}$/.test(stripped)) return stripped.slice(2);
  if (/^0[6-9]\d{9}$/.test(stripped)) return stripped.slice(1);
  return stripped;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidStudentName(value: string): boolean {
  const trimmed = value.trim();
  const lettersOnly = trimmed.replace(/\s+/g, "");
  return (
    trimmed.length >= 3 &&
    lettersOnly.length >= 3 &&
    /^[A-Za-z\s]+$/.test(trimmed)
  );
}

export function isValidCollegeName(value: string): boolean {
  return value.trim().length >= 3;
}

export function isValidBranch(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length >= 2 &&
    trimmed.length <= 80 &&
    trimmed.toLowerCase() !== "other" &&
    /[A-Za-z]/.test(trimmed)
  );
}

export function isValidInternshipCourse(value: string): boolean {
  return value.trim() === DEFAULT_INTERNSHIP_COURSE;
}

export function isValidLegacyInternshipCourse(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed === DEFAULT_INTERNSHIP_COURSE ||
    trimmed === "AIML" ||
    trimmed === "Data Analytics" ||
    trimmed === "Data Science"
  );
}

export function isValidIndianMobile(value: string): boolean {
  return /^[6-9]\d{9}$/.test(normalizeMobile(value));
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(value));
}

export function isValidPlatformUrl(value: string, domain: "linkedin.com" | "github.com"): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    const host = parsed.hostname.toLowerCase();
    const matchesDomain = host === domain || host.endsWith(`.${domain}`);
    return matchesDomain && parsed.pathname.length > 1;
  } catch {
    return false;
  }
}

export function normalizePlatformUrl(
  value: string,
  domain?: "linkedin.com" | "github.com"
): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    let host = parsed.hostname.toLowerCase();
    if (
      domain === "linkedin.com" ||
      host === "linkedin.com" ||
      host.endsWith(".linkedin.com")
    ) {
      host = "www.linkedin.com";
    } else if (
      domain === "github.com" ||
      host === "github.com" ||
      host.endsWith(".github.com")
    ) {
      host = "github.com";
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    return `https://${host}${cleanPath}`;
  } catch {
    return withProtocol.toLowerCase();
  }
}

export function normalizeOptionalPlatformUrl(
  value: string | null | undefined,
  domain?: "linkedin.com" | "github.com"
): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  return normalizePlatformUrl(trimmed, domain);
}

export function validateRegistrationFields(
  input: RegistrationPayload,
  options?: { allowEmptyInternshipCourse?: boolean; allowLegacyInternshipCourse?: boolean }
): ValidationErrors {
  const errors: ValidationErrors = {};

  if (!isValidStudentName(input.student_name)) {
    errors.student_name = "Enter a valid name (letters and spaces only, minimum 3 characters).";
  }

  if (!isValidCollegeName(input.college_name)) {
    errors.college_name = "Enter your college name (minimum 3 characters).";
  }

  if (!isValidBranch(input.branch)) {
    errors.branch = "Please select a branch or enter your branch name (minimum 2 characters).";
  }

  if (
    !(options?.allowEmptyInternshipCourse && !input.internship_course.trim()) &&
    !(options?.allowLegacyInternshipCourse
      ? isValidLegacyInternshipCourse(input.internship_course)
      : isValidInternshipCourse(input.internship_course))
  ) {
    errors.internship_course = "Course for internship must be AI/ML (Artificial Intelligence & Machine Learning).";
  }

  if (!isValidIndianMobile(input.mobile)) {
    errors.mobile = "Enter a valid 10-digit Indian mobile number (starting with 6-9).";
  }

  if (!isValidEmail(input.email)) {
    errors.email = "Enter a valid email address.";
  }

  if (
    input.linkedin_url.trim() &&
    !isValidPlatformUrl(input.linkedin_url, "linkedin.com")
  ) {
    errors.linkedin_url = "Enter a valid linkedin.com profile URL.";
  }

  if (
    input.github_url.trim() &&
    !isValidPlatformUrl(input.github_url, "github.com")
  ) {
    errors.github_url = "Enter a valid github.com profile URL.";
  }

  if (!Array.isArray(input.technical_skills) || input.technical_skills.length < 1) {
    errors.technical_skills = "Select at least 1 technical skill.";
  }

  return errors;
}

export function validateScreenshotMeta(
  file: { size: number; type: string; name: string } | null
): string | null {
  if (!file || file.size === 0) {
    return MISSING_SCREENSHOT_ERROR;
  }
  const lowerName = file.name.toLowerCase();
  const hasValidExt =
    lowerName.endsWith(".jpg") ||
    lowerName.endsWith(".jpeg") ||
    lowerName.endsWith(".png") ||
    lowerName.endsWith(".webp");
  const mime = file.type.toLowerCase().trim();
  const hasValidMime =
    mime === "image/jpeg" ||
    mime === "image/jpg" ||
    mime === "image/png" ||
    mime === "image/webp";

  if (!hasValidExt || !hasValidMime) {
    return INVALID_SCREENSHOT_FORMAT_ERROR;
  }

  if (file.size > MAX_SCREENSHOT_BYTES) {
    return OVERSIZED_SCREENSHOT_ERROR;
  }

  return null;
}

export function validateProfileImageMeta(
  file: { size: number; type: string; name: string } | null,
  maxBytes: number = getMaxProfileImageBytes()
): string | null {
  if (!file || file.size === 0) {
    return MISSING_PROFILE_IMAGE_ERROR;
  }
  const lowerName = file.name.toLowerCase();
  const hasValidExt =
    lowerName.endsWith(".jpg") ||
    lowerName.endsWith(".jpeg") ||
    lowerName.endsWith(".png") ||
    lowerName.endsWith(".webp");
  const mime = file.type.toLowerCase().trim();
  const hasValidMime =
    mime === "image/jpeg" ||
    mime === "image/jpg" ||
    mime === "image/png" ||
    mime === "image/webp";

  if (!hasValidExt || !hasValidMime) {
    return INVALID_PROFILE_IMAGE_FORMAT_ERROR;
  }

  const maxMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
  if (file.size > maxBytes) {
    return `Profile photo size must not exceed ${maxMb} MB.`;
  }

  return null;
}

function validateDocumentMeta(
  file: { size: number; type: string; name: string } | null,
  maxBytes: number,
  errors: { missing: string; invalidFormat: string; oversized: string }
): string | null {
  if (!file || file.size === 0) {
    return errors.missing;
  }

  const lowerName = file.name.toLowerCase();
  const hasValidExt =
    lowerName.endsWith(".pdf") ||
    lowerName.endsWith(".doc") ||
    lowerName.endsWith(".docx");

  const mime = file.type.toLowerCase().trim();
  const hasValidMime =
    mime === "" ||
    (ALLOWED_RESUME_MIME_TYPES as readonly string[]).includes(mime);

  if (!hasValidExt || !hasValidMime) {
    return errors.invalidFormat;
  }

  if (file.size > maxBytes) {
    return errors.oversized;
  }

  return null;
}

export function validateResumeMeta(
  file: { size: number; type: string; name: string } | null
): string | null {
  return validateDocumentMeta(file, MAX_RESUME_BYTES, {
    missing: MISSING_RESUME_ERROR,
    invalidFormat: INVALID_RESUME_FORMAT_ERROR,
    oversized: OVERSIZED_RESUME_ERROR,
  });
}

export function validateAssignmentDocumentMeta(
  file: { size: number; type: string; name: string } | null,
  maxBytes: number = getMaxAssignmentDocBytes()
): string | null {
  const maxMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
  return validateDocumentMeta(file, maxBytes, {
    missing: MISSING_ASSIGNMENT_DOC_ERROR,
    invalidFormat: INVALID_ASSIGNMENT_DOC_FORMAT_ERROR,
    oversized: `Document file size must not exceed ${maxMb} MB.`,
  });
}

export function detectDocumentSignature(
  buffer: Buffer,
  filename: string
): { mimeType: ResumeMimeType; ext: "pdf" | "doc" | "docx" } | null {
  const lowerName = filename.toLowerCase();

  // PDF: %PDF-
  if (lowerName.endsWith(".pdf")) {
    if (
      buffer.length >= 5 &&
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46 &&
      buffer[4] === 0x2d
    ) {
      return { mimeType: "application/pdf", ext: "pdf" };
    }
    return null;
  }

  // Legacy Word .doc (OLE2 CFBF): D0 CF 11 E0 A1 B1 1A E1
  if (lowerName.endsWith(".doc")) {
    if (
      buffer.length >= 8 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0 &&
      buffer[4] === 0xa1 &&
      buffer[5] === 0xb1 &&
      buffer[6] === 0x1a &&
      buffer[7] === 0xe1
    ) {
      return { mimeType: "application/msword", ext: "doc" };
    }
    return null;
  }

  // Modern Word .docx (ZIP/OOXML): PK\x03\x04
  if (lowerName.endsWith(".docx")) {
    if (
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04
    ) {
      return {
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ext: "docx",
      };
    }
    return null;
  }

  return null;
}

export function detectResumeSignature(
  buffer: Buffer,
  filename: string
): { mimeType: ResumeMimeType; ext: "pdf" | "doc" | "docx" } | null {
  return detectDocumentSignature(buffer, filename);
}

export function detectAssignmentDocumentSignature(
  buffer: Buffer,
  filename: string
): { mimeType: ResumeMimeType; ext: "pdf" | "doc" | "docx" } | null {
  return detectDocumentSignature(buffer, filename);
}

export function detectImageSignature(
  buffer: Buffer
): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buffer.length < 12) {
    if (buffer.length < 8) return null;
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}
