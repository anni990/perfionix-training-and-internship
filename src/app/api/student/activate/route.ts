import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, extractClientIp } from "@/lib/rate-limit";
import {
  buildStudentCookieOptions,
  computeStudentPortalState,
  createStudentSessionCookieValue,
  sanitizeStudentRecord,
  serializePaymentForPortal,
  STUDENT_COOKIE_NAME,
} from "@/lib/student-auth";
import {
  normalizeEmail,
  normalizeMobile,
  validateConfirmPassword,
  validatePassword,
} from "@/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const ip = extractClientIp(request.headers);
    const limitResult = checkRateLimit(`student-activate:${ip}`, 8, 15 * 60 * 1000);
    if (!limitResult.allowed) {
      return NextResponse.json(
        {
          error: `Too many activation attempts. Please try again in ${limitResult.retryAfterSeconds} seconds.`,
        },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(String(body?.email ?? ""));
    const mobile = normalizeMobile(String(body?.mobile ?? ""));
    const registrationId = String(body?.registrationId ?? "").trim();
    const password = String(body?.password ?? "");
    const confirmPassword = String(body?.confirmPassword ?? "");
    const rememberMe = Boolean(body?.rememberMe);

    if (!email || !mobile || !registrationId) {
      return NextResponse.json(
        {
          error:
            "Registered email, 10-digit mobile number, and Registration ID are all required.",
        },
        { status: 400 }
      );
    }

    const passwordError = validatePassword(password);
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 400 });
    }

    const confirmError = validateConfirmPassword(password, confirmPassword);
    if (confirmError) {
      return NextResponse.json({ error: confirmError }, { status: 400 });
    }

    const student = await prisma.student.findUnique({
      where: { email },
      include: {
        cycle: true,
        registration_id_mapping: { select: { old_registration_id: true } },
        payments: {
          orderBy: { created_at: "desc" },
        },
      },
    });

    const matchesRegId =
      student !== null &&
      (student.id === registrationId ||
        (student.registration_id ?? "").toUpperCase() ===
          registrationId.toUpperCase() ||
        student.registration_id_mapping?.old_registration_id === registrationId);

    if (
      !student ||
      !matchesRegId ||
      normalizeMobile(student.mobile) !== mobile
    ) {
      return NextResponse.json(
        {
          error:
            "Verification failed. Registered email, mobile number, and Registration ID do not match an account.",
        },
        { status: 404 }
      );
    }

    if (student.password_hash) {
      return NextResponse.json(
        {
          error:
            "A password is already configured for this account. Please sign in normally.",
        },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const updatedStudent = await prisma.student.update({
      where: { id: student.id },
      data: { password_hash: passwordHash },
      include: {
        cycle: true,
        payments: {
          orderBy: { created_at: "desc" },
        },
      },
    });

    const sessionCookie = await createStudentSessionCookieValue({
      studentId: updatedStudent.id,
      email: updatedStudent.email,
      rememberMe,
    });

    const portalState = computeStudentPortalState(updatedStudent.payments);

    const response = NextResponse.json({
      portalStatus: portalState.portalStatus,
      student: sanitizeStudentRecord(updatedStudent),
      latestPayment: portalState.latestPayment
        ? serializePaymentForPortal(portalState.latestPayment)
        : null,
    });

    response.cookies.set(
      STUDENT_COOKIE_NAME,
      sessionCookie.token,
      buildStudentCookieOptions(sessionCookie.maxAgeSeconds)
    );

    return response;
  } catch (error) {
    console.error("Student activation error:", error);
    return NextResponse.json(
      { error: "Unable to activate account right now." },
      { status: 500 }
    );
  }
}
