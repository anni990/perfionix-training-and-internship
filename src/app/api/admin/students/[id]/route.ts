import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { deletePaymentScreenshot, deleteProfileImage, deleteResume } from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";
import { reconcileCycleStateTx, runCycleTransaction } from "@/lib/registration-cycles";
import {
  findStudentDuplicates,
  mapPrismaUniqueError,
  normalizeUniqueStudentValues,
} from "@/lib/student-uniqueness";
import {
  isValidAcademicYear,
  isValidBranch,
  isValidCollegeName,
  isValidEmail,
  isValidIndianMobile,
  isValidLegacyInternshipCourse,
  isValidPlatformUrl,
  isValidStudentName,
  normalizeEmail,
  normalizeMobile,
  type ValidationErrors,
} from "@/lib/validation";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Student ID is required." }, { status: 400 });
  }

  try {
    const existingStudent = await prisma.student.findUnique({ where: { id } });
    if (!existingStudent) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));

    const student_name = String(
      body?.student_name ?? existingStudent.student_name
    ).trim();
    const college_name = String(
      body?.college_name ?? existingStudent.college_name
    ).trim();
    const branch = String(body?.branch ?? existingStudent.branch).trim();
    const rawAcademicYear =
      body?.academic_year !== undefined
        ? String(body.academic_year ?? "").trim()
        : (existingStudent.academic_year ?? "");
    const academic_year = rawAcademicYear || null;
    const rawCourse =
      body?.internship_course !== undefined
        ? String(body.internship_course ?? "").trim()
        : (existingStudent.internship_course ?? "");
    const internship_course = rawCourse || null;
    const mobile = normalizeMobile(String(body?.mobile ?? existingStudent.mobile));
    const email = normalizeEmail(String(body?.email ?? existingStudent.email));
    const rawLinkedin =
      body?.linkedin_url !== undefined
        ? String(body.linkedin_url ?? "").trim()
        : (existingStudent.linkedin_url ?? "");
    const rawGithub =
      body?.github_url !== undefined
        ? String(body.github_url ?? "").trim()
        : (existingStudent.github_url ?? "");
    const technical_skills = Array.isArray(body?.technical_skills)
      ? body.technical_skills.filter(
          (s: unknown): s is string => typeof s === "string" && s.trim().length > 0
        )
      : existingStudent.technical_skills;

    const fieldErrors: ValidationErrors = {};
    if (!isValidStudentName(student_name)) {
      fieldErrors.student_name =
        "Enter a valid name (letters and spaces only, minimum 3 characters).";
    }
    if (!isValidCollegeName(college_name)) {
      fieldErrors.college_name = "Enter your college name (minimum 3 characters).";
    }
    if (!isValidBranch(branch)) {
      fieldErrors.branch =
        "Please select a branch or enter your branch name (minimum 2 characters).";
    }
    if (academic_year && !isValidAcademicYear(academic_year)) {
      fieldErrors.academic_year = "Academic year must be 2 to 40 characters.";
    }
    if (
      internship_course !== null
        ? !isValidLegacyInternshipCourse(internship_course)
        : existingStudent.internship_course !== null
    ) {
      fieldErrors.internship_course = "Please select a valid internship course.";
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
    if (!Array.isArray(technical_skills) || technical_skills.length < 1) {
      fieldErrors.technical_skills = "Select at least 1 technical skill.";
    }

    if (Object.keys(fieldErrors).length > 0) {
      return NextResponse.json(
        { error: Object.values(fieldErrors)[0], fieldErrors },
        { status: 400 }
      );
    }

    const normalizedUnique = normalizeUniqueStudentValues({
      mobile,
      email,
      linkedin_url: rawLinkedin,
      github_url: rawGithub,
    });

    // Exclude the student's own record from duplicate checks
    const duplicates = await findStudentDuplicates(normalizedUnique, id);
    if (Object.keys(duplicates).length > 0) {
      return NextResponse.json(
        { error: Object.values(duplicates)[0], fieldErrors: duplicates },
        { status: 409 }
      );
    }

    const updated = await prisma.student.update({
      where: { id },
      data: {
        student_name,
        college_name,
        branch,
        academic_year,
        internship_course,
        mobile: normalizedUnique.mobile!,
        email: normalizedUnique.email!,
        linkedin_url: normalizedUnique.linkedin_url,
        github_url: normalizedUnique.github_url,
        technical_skills,
      },
      select: {
        id: true,
        registration_id: true,
        student_name: true,
        college_name: true,
        branch: true,
        academic_year: true,
        internship_course: true,
        mobile: true,
        email: true,
        linkedin_url: true,
        github_url: true,
        technical_skills: true,
        resume_url: true,
        resume_filename: true,
        profile_image_url: true,
        registration_status: true,
        created_at: true,
        payments: {
          orderBy: { uploaded_at: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            amount: true,
            screenshot_url: true,
            reject_reason: true,
            uploaded_at: true,
          },
        },
      },
    });

    return NextResponse.json({ student: updated });
  } catch (error) {
    const uniqueErrors = mapPrismaUniqueError(error);
    if (uniqueErrors) {
      return NextResponse.json(
        { error: Object.values(uniqueErrors)[0], fieldErrors: uniqueErrors },
        { status: 409 }
      );
    }

    console.error("Update student error:", error);
    return NextResponse.json(
      { error: "Unable to update student record." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Student ID is required." }, { status: 400 });
  }

  try {
    const student = await prisma.student.findUnique({
      where: { id },
      include: {
        payments: {
          select: { screenshot_url: true },
        },
        doubts: {
          select: { screenshot_url: true },
        },
      },
    });

    if (!student) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }

    await runCycleTransaction(async (tx) => {
      await tx.student.delete({ where: { id } });
      await reconcileCycleStateTx(tx, new Date());
    });

    await Promise.all([
      ...student.payments.map((p) => deletePaymentScreenshot(p.screenshot_url)),
      ...student.doubts.map((d) => deletePaymentScreenshot(d.screenshot_url)),
      deleteResume(student.resume_url),
      deleteProfileImage(student.profile_image_public_id, student.profile_image_url),
    ]);

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (error) {
    console.error("Delete student error:", error);
    return NextResponse.json(
      { error: "Unable to delete student record." },
      { status: 500 }
    );
  }
}
