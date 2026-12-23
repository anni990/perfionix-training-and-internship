import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { db } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getStudentAuthContext,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";
import { validateConfirmPassword, validatePassword } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Lets a signed-in student replace their password. No OTP: the current password is the proof. */
export async function POST(request: NextRequest) {
  const ctx = await getStudentAuthContext();
  if (!ctx) return unauthorizedStudentResponse();

  try {
    const limit = checkRateLimit(`student-change-password:${ctx.student.id}`, 8, 15 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: `Too many attempts. Try again in ${limit.retryAfterSeconds} seconds.` },
        { status: 429, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const body = await request.json().catch(() => ({}));
    const currentPassword = String(body?.currentPassword ?? "");
    const newPassword = String(body?.newPassword ?? "");
    const confirmPassword = String(body?.confirmPassword ?? "");

    if (!ctx.student.password_hash) {
      return NextResponse.json(
        { error: "Account password is not configured. Contact support." },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const fieldErrors: Record<string, string> = {};
    if (!currentPassword) fieldErrors.currentPassword = "Enter your current password.";
    const newError = validatePassword(newPassword);
    if (newError) fieldErrors.newPassword = newError;
    const confirmError = validateConfirmPassword(newPassword, confirmPassword);
    if (confirmError) fieldErrors.confirmPassword = confirmError;
    if (!newError && newPassword === currentPassword) {
      fieldErrors.newPassword = "New password must be different from the current password.";
    }
    if (Object.keys(fieldErrors).length > 0) {
      return NextResponse.json(
        { error: Object.values(fieldErrors)[0], fieldErrors },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const valid = await bcrypt.compare(currentPassword, ctx.student.password_hash);
    if (!valid) {
      return NextResponse.json(
        {
          error: "Current password is incorrect.",
          fieldErrors: { currentPassword: "Current password is incorrect." },
        },
        { status: 401, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    await db.student.update({
      where: { id: ctx.student.id },
      data: { password_hash: await bcrypt.hash(newPassword, 12) },
    });

    // Sign out every other device; this session stays signed in.
    await db.studentSession.updateMany({
      where: { student_id: ctx.student.id, revoked_at: null, id: { not: ctx.sessionId } },
      data: { revoked_at: new Date() },
    });

    return NextResponse.json(
      { ok: true, message: "Password changed successfully." },
      { headers: NO_STORE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("Student change-password error:", error);
    return NextResponse.json(
      { error: "Unable to change password right now. Please try again." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
