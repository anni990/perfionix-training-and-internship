import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, extractClientIp, resetRateLimit } from "@/lib/rate-limit";
import {
  buildStudentCookieOptions,
  computeStudentPortalState,
  createStudentSessionCookieValue,
  sanitizeStudentRecord,
  serializePaymentForPortal,
  STUDENT_COOKIE_NAME,
} from "@/lib/student-auth";
import { normalizeEmail } from "@/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const ip = extractClientIp(request.headers);
    const body = await request.json().catch(() => ({}));
    const rawIdentifier = String(body?.email ?? "").trim();
    const password = String(body?.password ?? "");
    const rememberMe = Boolean(body?.rememberMe);

    const identifierLower = normalizeEmail(rawIdentifier);
    if (!identifierLower || !password) {
      return NextResponse.json(
        { error: "Email address (or Registration ID) and password are required." },
        { status: 400 }
      );
    }

    const rateKey = `student-login:${ip}:${identifierLower}`;
    const limitResult = checkRateLimit(rateKey, 10, 15 * 60 * 1000);
    if (!limitResult.allowed) {
      return NextResponse.json(
        {
          error: `Too many sign-in attempts. Please wait ${limitResult.retryAfterSeconds} seconds before trying again.`,
        },
        { status: 429 }
      );
    }

    const student = await prisma.student.findFirst({
      where: {
        OR: [
          { email: identifierLower },
          { registration_id: { equals: rawIdentifier, mode: "insensitive" } },
          { id: rawIdentifier },
          {
            registration_id_mapping: {
              old_registration_id: rawIdentifier,
            },
          },
        ],
      },
      include: {
        cycle: true,
        payments: {
          orderBy: { created_at: "desc" },
        },
      },
    });

    if (!student) {
      return NextResponse.json(
        { error: "Invalid email address or password." },
        { status: 401 }
      );
    }

    if (!student.password_hash) {
      return NextResponse.json(
        {
          error:
            "Your account was registered before student passwords were enabled. Complete one-time account password activation to sign in.",
          needsActivation: true,
        },
        { status: 403 }
      );
    }

    const matches = await bcrypt.compare(password, student.password_hash);
    if (!matches) {
      return NextResponse.json(
        { error: "Invalid email address or password." },
        { status: 401 }
      );
    }

    resetRateLimit(rateKey);

    const sessionCookie = await createStudentSessionCookieValue({
      studentId: student.id,
      email: student.email,
      rememberMe,
    });

    const portalState = computeStudentPortalState(student.payments);

    const response = NextResponse.json({
      portalStatus: portalState.portalStatus,
      student: sanitizeStudentRecord(student),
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
    console.error("Student login error:", error);
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 }
    );
  }
}
