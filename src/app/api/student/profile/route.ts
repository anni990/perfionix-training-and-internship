import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_CACHE_HEADERS } from "@/lib/app-version";
import { db } from "@/lib/db";
import {
  buildStudentCookieOptions,
  createStudentSessionCookieValue,
  getStudentAuthContext,
  sanitizeStudentRecord,
  STUDENT_COOKIE_NAME,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";
import {
  findStudentDuplicates,
  mapUniqueError,
  normalizeUniqueStudentValues,
} from "@/lib/student-uniqueness";
import { revalidateTrainingPaths } from "@/lib/training-modules";
import {
  isValidAcademicYear,
  isValidBranch,
  isValidCollegeName,
  isValidEmail,
  isValidIndianMobile,
  isValidPlatformUrl,
  isValidStudentName,
  normalizeEmail,
  normalizeMobile,
} from "@/lib/validation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function PATCH(request: NextRequest) {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }

  try {
    const body = await request.json().catch(() => ({}));

    const studentName = String(
      body?.student_name ?? ctx.student.student_name
    ).trim();
    const collegeName = String(
      body?.college_name ?? ctx.student.college_name
    ).trim();
    const branch = String(body?.branch ?? ctx.student.branch).trim();
    const rawAcademicYear =
      body?.academic_year !== undefined
        ? String(body.academic_year ?? "").trim()
        : (ctx.student.academic_year ?? "");
    const academicYear = rawAcademicYear || null;

    if (
      body?.email !== undefined &&
      normalizeEmail(String(body.email ?? "")) !== ctx.student.email
    ) {
      return NextResponse.json(
        {
          error: "Registered email address cannot be modified.",
          fieldErrors: {
            email: "Registered email address is locked and cannot be changed.",
          },
        },
        { status: 403, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    if (
      body?.mobile !== undefined &&
      normalizeMobile(String(body.mobile ?? "")) !== ctx.student.mobile
    ) {
      return NextResponse.json(
        {
          error: "Registered mobile number cannot be modified.",
          fieldErrors: {
            mobile: "Registered mobile number is locked and cannot be changed.",
          },
        },
        { status: 403, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const mobile = ctx.student.mobile;
    const email = ctx.student.email;
    const rawLinkedin =
      body?.linkedin_url !== undefined
        ? String(body.linkedin_url ?? "").trim()
        : (ctx.student.linkedin_url ?? "");
    const rawGithub =
      body?.github_url !== undefined
        ? String(body.github_url ?? "").trim()
        : (ctx.student.github_url ?? "");

    const fieldErrors: Record<string, string> = {};
    if (!isValidStudentName(studentName)) {
      fieldErrors.student_name =
        "Enter a valid full name (letters and spaces only, minimum 3 characters).";
    }
    if (!isValidCollegeName(collegeName)) {
      fieldErrors.college_name = "Enter your college name (minimum 3 characters).";
    }
    if (!isValidBranch(branch)) {
      fieldErrors.branch =
        "Please select a branch or enter your branch name (minimum 2 characters).";
    }
    if (academicYear && !isValidAcademicYear(academicYear)) {
      fieldErrors.academic_year = "Academic year must be between 2 and 40 characters.";
    }
    if (!isValidIndianMobile(mobile)) {
      fieldErrors.mobile =
        "Enter a valid 10-digit Indian mobile number (starting with 6-9).";
    }
    if (!isValidEmail(email)) {
      fieldErrors.email = "Enter a valid email address.";
    }
    if (rawLinkedin && !isValidPlatformUrl(rawLinkedin, "linkedin.com")) {
      fieldErrors.linkedin_url = "Enter a valid linkedin.com profile URL.";
    }
    if (rawGithub && !isValidPlatformUrl(rawGithub, "github.com")) {
      fieldErrors.github_url = "Enter a valid github.com profile URL.";
    }

    if (Object.keys(fieldErrors).length > 0) {
      return NextResponse.json(
        { error: Object.values(fieldErrors)[0], fieldErrors },
        { status: 400, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const normalizedUnique = normalizeUniqueStudentValues({
      mobile,
      email,
      linkedin_url: rawLinkedin,
      github_url: rawGithub,
    });

    const emailChanged = normalizedUnique.email !== ctx.student.email;
    const mobileChanged = normalizedUnique.mobile !== ctx.student.mobile;

    const now = new Date();
    const minVerifiedWindow = new Date(now.getTime() - 30 * 60 * 1000);
    const verifiedIdsToConsume: string[] = [];

    if (emailChanged) {
      const emailVerificationId =
        typeof body?.emailVerificationId === "string"
          ? body.emailVerificationId.trim()
          : "";
      const verifiedEmailChallenge = await db.studentContactVerification.findFirst({
        where: {
          ...(emailVerificationId ? { id: emailVerificationId } : {}),
          student_id: ctx.student.id,
          target_type: "email",
          target_value: normalizedUnique.email!,
          verified_at: { gte: minVerifiedWindow },
        },
        orderBy: { verified_at: "desc" },
      });

      if (!verifiedEmailChallenge) {
        return NextResponse.json(
          {
            error: "Please verify your new email address before saving changes.",
            fieldErrors: {
              email: "Verification required before changing your login email address.",
            },
          },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      verifiedIdsToConsume.push(verifiedEmailChallenge.id);
    }

    if (mobileChanged) {
      const mobileVerificationId =
        typeof body?.mobileVerificationId === "string"
          ? body.mobileVerificationId.trim()
          : "";
      const verifiedMobileChallenge = await db.studentContactVerification.findFirst({
        where: {
          ...(mobileVerificationId ? { id: mobileVerificationId } : {}),
          student_id: ctx.student.id,
          target_type: "mobile",
          target_value: normalizedUnique.mobile!,
          verified_at: { gte: minVerifiedWindow },
        },
        orderBy: { verified_at: "desc" },
      });

      if (!verifiedMobileChallenge) {
        return NextResponse.json(
          {
            error: "Please verify your new mobile number before saving changes.",
            fieldErrors: {
              mobile: "Verification required before changing your registered mobile number.",
            },
          },
          { status: 400, headers: NO_STORE_CACHE_HEADERS }
        );
      }
      verifiedIdsToConsume.push(verifiedMobileChallenge.id);
    }

    const duplicates = await findStudentDuplicates(normalizedUnique, ctx.student.id);
    if (Object.keys(duplicates).length > 0) {
      return NextResponse.json(
        { error: Object.values(duplicates)[0], fieldErrors: duplicates },
        { status: 409, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    const updatedStudent = await db.$transaction(async (tx) => {
      const saved = await tx.student.update({
        where: { id: ctx.student.id },
        data: {
          student_name: studentName,
          college_name: collegeName,
          branch,
          academic_year: academicYear,
          mobile: normalizedUnique.mobile!,
          email: normalizedUnique.email!,
          linkedin_url: normalizedUnique.linkedin_url,
          github_url: normalizedUnique.github_url,
        },
        include: { cycle: true },
      });

      if (verifiedIdsToConsume.length > 0) {
        await tx.studentContactVerification.deleteMany({
          where: { id: { in: verifiedIdsToConsume } },
        });
      }

      return saved;
    });

    revalidateTrainingPaths();

    const response = NextResponse.json(
      {
        ok: true,
        student: sanitizeStudentRecord(updatedStudent),
        emailUpdated: emailChanged,
      },
      { headers: NO_STORE_CACHE_HEADERS }
    );

    if (emailChanged) {
      const freshSession = await createStudentSessionCookieValue({
        studentId: updatedStudent.id,
        email: updatedStudent.email,
        rememberMe: true,
      });
      await db.studentSession
        .update({
          where: { id: ctx.sessionId },
          data: { revoked_at: new Date() },
        })
        .catch(() => {});

      response.cookies.set(
        STUDENT_COOKIE_NAME,
        freshSession.token,
        buildStudentCookieOptions(freshSession.maxAgeSeconds)
      );
    }

    return response;
  } catch (error) {
    const uniqueErrors = mapUniqueError(error);
    if (uniqueErrors) {
      return NextResponse.json(
        { error: Object.values(uniqueErrors)[0], fieldErrors: uniqueErrors },
        { status: 409, headers: NO_STORE_CACHE_HEADERS }
      );
    }

    console.error("Student profile update error:", error);
    return NextResponse.json(
      { error: "Unable to update your profile right now. Please try again." },
      { status: 500, headers: NO_STORE_CACHE_HEADERS }
    );
  }
}
