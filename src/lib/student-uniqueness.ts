import { db, UniqueConstraintError, type StudentWhere } from "@/lib/db";
import {
  DUPLICATE_FIELD_ERRORS,
  normalizeEmail,
  normalizeMobile,
  normalizeOptionalPlatformUrl,
} from "@/lib/validation";

export type UniqueStudentField = "mobile" | "email" | "linkedin_url" | "github_url";

export interface NormalizedUniqueStudentValues {
  mobile: string | null;
  email: string | null;
  linkedin_url: string | null;
  github_url: string | null;
}

export function normalizeUniqueStudentValues(input: {
  mobile?: string | null;
  email?: string | null;
  linkedin_url?: string | null;
  github_url?: string | null;
}): NormalizedUniqueStudentValues {
  const mobileRaw = (input.mobile ?? "").trim();
  const emailRaw = (input.email ?? "").trim();

  return {
    mobile: mobileRaw ? normalizeMobile(mobileRaw) : null,
    email: emailRaw ? normalizeEmail(emailRaw) : null,
    linkedin_url: normalizeOptionalPlatformUrl(input.linkedin_url, "linkedin.com"),
    github_url: normalizeOptionalPlatformUrl(input.github_url, "github.com"),
  };
}

/**
 * Checks whether any of mobile, email, linkedin_url, or github_url already exist
 * on another Student record. Pass `excludeStudentId` when updating an existing student.
 */
export async function findStudentDuplicates(
  values: NormalizedUniqueStudentValues,
  excludeStudentId?: string
): Promise<Partial<Record<UniqueStudentField, string>>> {
  const orConditions: StudentWhere[] = [];

  if (values.mobile) {
    orConditions.push({ mobile: values.mobile });
  }
  if (values.email) {
    orConditions.push({ email: values.email });
  }
  if (values.linkedin_url) {
    orConditions.push({ linkedin_url: values.linkedin_url });
  }
  if (values.github_url) {
    orConditions.push({ github_url: values.github_url });
  }

  if (orConditions.length === 0) {
    return {};
  }

  const matches = await db.student.findMany({
    where: {
      ...(excludeStudentId ? { NOT: { id: excludeStudentId } } : {}),
      OR: orConditions,
    },
    select: {
      mobile: true,
      email: true,
      linkedin_url: true,
      github_url: true,
    },
  });

  const errors: Partial<Record<UniqueStudentField, string>> = {};

  for (const row of matches) {
    if (values.mobile && normalizeMobile(row.mobile) === values.mobile) {
      errors.mobile = DUPLICATE_FIELD_ERRORS.mobile;
    }
    if (values.email && normalizeEmail(row.email) === values.email) {
      errors.email = DUPLICATE_FIELD_ERRORS.email;
    }
    if (
      values.linkedin_url &&
      normalizeOptionalPlatformUrl(row.linkedin_url, "linkedin.com") === values.linkedin_url
    ) {
      errors.linkedin_url = DUPLICATE_FIELD_ERRORS.linkedin_url;
    }
    if (
      values.github_url &&
      normalizeOptionalPlatformUrl(row.github_url, "github.com") === values.github_url
    ) {
      errors.github_url = DUPLICATE_FIELD_ERRORS.github_url;
    }
  }

  return errors;
}

/**
 * Maps a unique constraint error on Student into field-level messages.
 */
export function mapUniqueError(
  error: unknown
): Partial<Record<UniqueStudentField, string>> | null {
  if (!(error instanceof UniqueConstraintError)) {
    return null;
  }

  const fieldErrors: Partial<Record<UniqueStudentField, string>> = {};
  for (const field of ["mobile", "email", "linkedin_url", "github_url"] as const) {
    if (error.fields.includes(field)) {
      fieldErrors[field] = DUPLICATE_FIELD_ERRORS[field];
    }
  }

  return Object.keys(fieldErrors).length > 0 ? fieldErrors : null;
}
