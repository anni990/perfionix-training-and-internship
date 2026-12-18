import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, extractClientIp } from "@/lib/rate-limit";
import {
  getStudentAuthContext,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";
import {
  findStudentDuplicates,
  normalizeUniqueStudentValues,
} from "@/lib/student-uniqueness";
import {
  isValidEmail,
  isValidIndianMobile,
  normalizeEmail,
  normalizeMobile,
} from "@/lib/validation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function hashVerificationCode(code: string): string {
  return crypto.createHash("sha256").update(code).digest("hex");
}

function maskContactValue(type: "email" | "mobile", value: string): string {
  if (type === "mobile") {
    return `${value.slice(0, 2)}******${value.slice(-2)}`;
  }
  const [local, domain] = value.split("@");
  if (!local || !domain) return value;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export async function POST(request: NextRequest) {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }

  try {
    const ip = extractClientIp(request.headers);
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action ?? "").trim();

    if (action === "send_code") {
      const rateLimit = checkRateLimit(
        `profile-contact-send:${ctx.student.id}:${ip}`,
        8,
        15 * 60 * 1000
      );
      if (!rateLimit.allowed) {
        return NextResponse.json(
          {
            error: `Too many verification requests. Please wait ${rateLimit.retryAfterSeconds} seconds.`,
          },
          { status: 429, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      const targetType =
        body?.targetType === "email"
          ? "email"
          : body?.targetType === "mobile"
            ? "mobile"
            : null;
      const currentPassword = String(body?.currentPassword ?? "");
      const rawValue = String(body?.targetValue ?? "");

      if (!targetType) {
        return NextResponse.json(
          { error: "Verification target type must be email or mobile." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      if (!ctx.student.password_hash) {
        return NextResponse.json(
          { error: "Account password is not configured. Contact support." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      const passwordValid = await bcrypt.compare(
        currentPassword,
        ctx.student.password_hash
      );
      if (!passwordValid) {
        return NextResponse.json(
          { error: "Current password is incorrect." },
          { status: 401, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      const normalizedValue =
        targetType === "email"
          ? normalizeEmail(rawValue)
          : normalizeMobile(rawValue);

      if (targetType === "email" && !isValidEmail(normalizedValue)) {
        return NextResponse.json(
          { error: "Enter a valid new email address." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      if (targetType === "mobile" && !isValidIndianMobile(normalizedValue)) {
        return NextResponse.json(
          { error: "Enter a valid 10-digit Indian mobile number (starting with 6-9)." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      if (
        (targetType === "email" && normalizedValue === ctx.student.email) ||
        (targetType === "mobile" && normalizedValue === ctx.student.mobile)
      ) {
        return NextResponse.json(
          {
            error: `New ${targetType} matches your current verified ${targetType}.`,
          },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      const dupCheckPayload = normalizeUniqueStudentValues({
        email: targetType === "email" ? normalizedValue : ctx.student.email,
        mobile: targetType === "mobile" ? normalizedValue : ctx.student.mobile,
      });
      const duplicates = await findStudentDuplicates(dupCheckPayload, ctx.student.id);
      if (duplicates[targetType]) {
        return NextResponse.json(
          { error: duplicates[targetType], fieldErrors: { [targetType]: duplicates[targetType] } },
          { status: 409, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      const code = String(crypto.randomInt(100000, 999999));
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      // Expire earlier unverified attempts for this target type cleanly
      await prisma.studentContactVerification.deleteMany({
        where: {
          student_id: ctx.student.id,
          target_type: targetType,
          verified_at: null,
        },
      });

      const record = await prisma.studentContactVerification.create({
        data: {
          student_id: ctx.student.id,
          target_type: targetType,
          target_value: normalizedValue,
          code_hash: hashVerificationCode(code),
          expires_at: expiresAt,
        },
      });

      return NextResponse.json(
        {
          ok: true,
          verificationId: record.id,
          targetType,
          maskedTarget: maskContactValue(targetType, normalizedValue),
          expiresInSeconds: 600,
          verificationCodePreview: code,
        },
        { headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (action === "confirm_code") {
      const verificationId = String(body?.verificationId ?? "").trim();
      const code = String(body?.code ?? "").trim();
      if (!verificationId || !/^\d{6}$/.test(code)) {
        return NextResponse.json(
          { error: "Enter the 6-digit verification code." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      const challenge = await prisma.studentContactVerification.findUnique({
        where: { id: verificationId },
      });

      if (!challenge || challenge.student_id !== ctx.student.id) {
        return NextResponse.json(
          { error: "Verification challenge not found. Request a new code." },
          { status: 404, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      if (challenge.verified_at) {
        return NextResponse.json(
          { ok: true, verified: true, verificationId: challenge.id },
          { headers: NO_STORE_CACHE_HEADERS }
        );
      }

      if (challenge.expires_at <= new Date()) {
        return NextResponse.json(
          { error: "Verification code expired. Please request a new code." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      if (challenge.attempts >= 5) {
        return NextResponse.json(
          { error: "Too many incorrect attempts. Please request a new verification code." },
          { status: 429, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      const matches = hashVerificationCode(code) === challenge.code_hash;
      if (!matches) {
        await prisma.studentContactVerification.update({
          where: { id: challenge.id },
          data: { attempts: { increment: 1 } },
        });
        return NextResponse.json(
          { error: "Invalid verification code." },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }

      await prisma.studentContactVerification.update({
        where: { id: challenge.id },
        data: { verified_at: new Date() },
      });

      return NextResponse.json(
        {
          ok: true,
          verified: true,
          verificationId: challenge.id,
          targetType: challenge.target_type,
          targetValue: challenge.target_value,
        },
        { headers: NO_STORE_CACHE_HEADERS }
      );
    }

    return NextResponse.json(
      { error: "Unsupported verification action." },
      { status: 400, headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Student contact verification error:", error);
    return NextResponse.json(
      { error: "Unable to process contact verification." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
