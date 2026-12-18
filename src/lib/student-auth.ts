import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import type {
  Payment,
  PaymentVerificationStatus,
  RegistrationCycle,
  Student,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  STUDENT_COOKIE_NAME,
  signStudentToken,
  verifyStudentToken,
  type StudentJwtPayload,
} from "@/lib/student-jwt";

export { STUDENT_COOKIE_NAME, signStudentToken, verifyStudentToken };
export type { StudentJwtPayload };

export function hashSessionTokenId(jti: string): string {
  return crypto.createHash("sha256").update(jti).digest("hex");
}

export async function createStudentSessionCookieValue(input: {
  studentId: string;
  email: string;
  rememberMe: boolean;
}): Promise<{ token: string; expiresAt: Date; maxAgeSeconds: number }> {
  const jti = crypto.randomUUID();
  const maxAgeSeconds = input.rememberMe
    ? 30 * 24 * 60 * 60
    : 24 * 60 * 60;
  const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000);

  await prisma.studentSession.create({
    data: {
      student_id: input.studentId,
      token_hash: hashSessionTokenId(jti),
      remember_me: input.rememberMe,
      expires_at: expiresAt,
    },
  });

  const token = await signStudentToken({
    studentId: input.studentId,
    email: input.email,
    jti,
    rememberMe: input.rememberMe,
  });

  return { token, expiresAt, maxAgeSeconds };
}

export function buildStudentCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export function serializePaymentForPortal(payment: Payment) {
  return {
    id: payment.id,
    payment_channel: payment.payment_channel,
    cashfree_order_id: payment.cashfree_order_id,
    cashfree_payment_id: payment.cashfree_payment_id,
    upi_utr: payment.upi_utr,
    amount: Number(payment.amount),
    currency: payment.currency,
    status: payment.status,
    verification_status: payment.verification_status,
    is_test_payment: payment.is_test_payment,
    payment_method: payment.payment_method,
    failure_reason: payment.failure_reason,
    reject_reason: payment.reject_reason,
    has_screenshot: Boolean(payment.screenshot_url),
    verified_by: payment.verified_by,
    created_at: payment.created_at.toISOString(),
    completed_at: payment.completed_at?.toISOString() ?? null,
    uploaded_at: payment.uploaded_at.toISOString(),
    verified_at: payment.verified_at?.toISOString() ?? null,
    approved_at: payment.approved_at?.toISOString() ?? null,
    rejected_at: payment.rejected_at?.toISOString() ?? null,
  };
}

export function computeStudentPortalState(
  payments: Payment[]
): {
  portalStatus: PaymentVerificationStatus;
  latestPayment: Payment | null;
  approvedPayment: Payment | null;
} {
  const nonTestPayments = payments.filter((p) => !p.is_test_payment);
  const approvedPayment =
    nonTestPayments.find((p) => p.verification_status === "APPROVED") ?? null;

  const latestNonTest = nonTestPayments[0] ?? null;
  const latestAny = latestNonTest ?? payments[0] ?? null;

  if (approvedPayment) {
    return {
      portalStatus: "APPROVED",
      latestPayment: approvedPayment,
      approvedPayment,
    };
  }

  if (latestNonTest?.verification_status === "REJECTED") {
    return {
      portalStatus: "REJECTED",
      latestPayment: latestNonTest,
      approvedPayment: null,
    };
  }

  return {
    portalStatus: "PENDING",
    latestPayment: latestAny,
    approvedPayment: null,
  };
}

export function sanitizeStudentRecord(
  student: Student & { cycle: RegistrationCycle | null }
) {
  const versionTs = student.profile_image_updated_at?.getTime();
  let versionedImageUrl: string | null = student.profile_image_url ?? null;
  if (versionedImageUrl && versionTs) {
    const separator = versionedImageUrl.includes("?") ? "&" : "?";
    versionedImageUrl = `${versionedImageUrl}${separator}v=${versionTs}`;
  }

  return {
    id: student.id,
    registration_id: student.registration_id ?? null,
    student_name: student.student_name,
    college_name: student.college_name,
    branch: student.branch,
    academic_year: student.academic_year ?? null,
    internship_course: student.internship_course || "AI/ML",
    mobile: student.mobile,
    email: student.email,
    linkedin_url: student.linkedin_url,
    github_url: student.github_url,
    technical_skills: student.technical_skills,
    resume_filename: student.resume_filename,
    profile_image_url: versionedImageUrl,
    profile_image_updated_at: student.profile_image_updated_at?.toISOString() ?? null,
    registration_status: student.registration_status,
    cycle_id: student.cycle_id,
    cycle: student.cycle
      ? {
          id: student.cycle.id,
          cycle_number: student.cycle.cycle_number,
          name: student.cycle.name,
        }
      : null,
    created_at: student.created_at.toISOString(),
  };
}

export interface StudentAuthContext {
  sessionId: string;
  student: Student & {
    cycle: RegistrationCycle | null;
    payments: Payment[];
  };
  portalStatus: PaymentVerificationStatus;
  latestPayment: Payment | null;
}

export async function getStudentAuthContextFromToken(
  token: string | undefined
): Promise<StudentAuthContext | null> {
  if (!token) return null;

  const verified = await verifyStudentToken(token);
  if (!verified) return null;

  const tokenHash = hashSessionTokenId(verified.jti);
  const now = new Date();

  const dbSession = await prisma.studentSession.findUnique({
    where: { token_hash: tokenHash },
    include: {
      student: {
        include: {
          cycle: true,
          payments: {
            orderBy: { created_at: "desc" },
          },
        },
      },
    },
  });

  if (
    !dbSession ||
    dbSession.revoked_at !== null ||
    dbSession.expires_at <= now ||
    dbSession.student_id !== verified.sub ||
    !dbSession.student
  ) {
    return null;
  }

  const portalState = computeStudentPortalState(dbSession.student.payments);

  return {
    sessionId: dbSession.id,
    student: dbSession.student,
    portalStatus: portalState.portalStatus,
    latestPayment: portalState.latestPayment,
  };
}

export async function getStudentAuthContext(): Promise<StudentAuthContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(STUDENT_COOKIE_NAME)?.value;
  return getStudentAuthContextFromToken(token);
}

export async function revokeCurrentStudentSession(token: string | undefined) {
  if (!token) return;
  const verified = await verifyStudentToken(token);
  if (!verified) return;

  await prisma.studentSession.updateMany({
    where: {
      token_hash: hashSessionTokenId(verified.jti),
      revoked_at: null,
    },
    data: {
      revoked_at: new Date(),
    },
  });
}

export function clearStudentSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(STUDENT_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}

export function unauthorizedStudentResponse(
  message = "Unauthorized"
): NextResponse {
  return clearStudentSessionCookie(
    NextResponse.json({ error: message, sessionRevoked: true }, { status: 401 })
  );
}
