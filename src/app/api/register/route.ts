import { NextRequest, NextResponse } from "next/server";
import { deleteResume, storeResume } from "@/lib/cloudinary";
import { getEffectiveCheckoutAmount } from "@/lib/cashfree";
import { attachCheckoutSessionCookie } from "@/lib/checkout-session";
import { prisma } from "@/lib/prisma";
import {
  findStudentDuplicates,
  mapPrismaUniqueError,
  normalizeUniqueStudentValues,
} from "@/lib/student-uniqueness";
import {
  detectResumeSignature,
  DUPLICATE_FIELD_ERRORS,
  INVALID_RESUME_FORMAT_ERROR,
  MISSING_RESUME_ERROR,
  normalizeEmail,
  normalizeMobile,
  validateRegistrationFields,
  validateResumeMeta,
} from "@/lib/validation";

export async function POST(request: NextRequest) {
  let uploadedResumeUrl: string | null = null;

  try {
    const formData = await request.formData();

    const rawSkills = formData.get("technical_skills");
    let parsedSkills: string[] = [];
    if (typeof rawSkills === "string") {
      try {
        const json = JSON.parse(rawSkills);
        if (Array.isArray(json)) {
          parsedSkills = json.filter(
            (s): s is string => typeof s === "string" && s.trim().length > 0
          );
        }
      } catch {
        parsedSkills = rawSkills
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }

    const payload = {
      student_name: String(formData.get("student_name") ?? "").trim(),
      college_name: String(formData.get("college_name") ?? "").trim(),
      branch: String(formData.get("branch") ?? "").trim(),
      mobile: normalizeMobile(String(formData.get("mobile") ?? "")),
      email: normalizeEmail(String(formData.get("email") ?? "")),
      linkedin_url: String(formData.get("linkedin_url") ?? "").trim(),
      github_url: String(formData.get("github_url") ?? "").trim(),
      technical_skills: parsedSkills,
    };

    const fieldErrors = validateRegistrationFields(payload);

    const resumeEntry = formData.get("resume");
    let resumeFile: File | null = null;
    if (!resumeEntry || !(resumeEntry instanceof File) || resumeEntry.size === 0) {
      fieldErrors.resume = MISSING_RESUME_ERROR;
    } else {
      const resumeMetaError = validateResumeMeta({
        size: resumeEntry.size,
        type: resumeEntry.type,
        name: resumeEntry.name,
      });
      if (resumeMetaError) {
        fieldErrors.resume = resumeMetaError;
      } else {
        resumeFile = resumeEntry;
      }
    }

    if (Object.keys(fieldErrors).length > 0 || !resumeFile) {
      const firstError =
        Object.values(fieldErrors)[0] || "Invalid registration fields.";
      return NextResponse.json(
        { error: firstError, fieldErrors },
        { status: 400 }
      );
    }

    const resumeBuffer = Buffer.from(await resumeFile.arrayBuffer());
    const detectedResume = detectResumeSignature(resumeBuffer, resumeFile.name);
    if (!detectedResume) {
      return NextResponse.json(
        {
          error: INVALID_RESUME_FORMAT_ERROR,
          fieldErrors: { resume: INVALID_RESUME_FORMAT_ERROR },
        },
        { status: 400 }
      );
    }

    const normalizedUnique = normalizeUniqueStudentValues(payload);

    // Inspect all existing records matching any of the 4 unique fields
    const orClauses = [
      normalizedUnique.mobile ? { mobile: normalizedUnique.mobile } : null,
      normalizedUnique.email ? { email: normalizedUnique.email } : null,
      normalizedUnique.linkedin_url
        ? { linkedin_url: normalizedUnique.linkedin_url }
        : null,
      normalizedUnique.github_url
        ? { github_url: normalizedUnique.github_url }
        : null,
    ].filter((c): c is NonNullable<typeof c> => c !== null);

    const matchedStudents =
      orClauses.length > 0
        ? await prisma.student.findMany({
            where: { OR: orClauses },
            include: {
              payments: {
                where: {
                  is_test_payment: false,
                  status: { in: ["Success", "Verified"] },
                },
                select: { id: true },
                take: 1,
              },
            },
          })
        : [];

    // Check if the user is resuming an existing pending/failed registration
    const canResumeExisting =
      matchedStudents.length === 1 &&
      matchedStudents[0].registration_status !== "Confirmed" &&
      matchedStudents[0].payments.length === 0 &&
      normalizeEmail(matchedStudents[0].email) === normalizedUnique.email &&
      normalizeMobile(matchedStudents[0].mobile) === normalizedUnique.mobile;

    if (matchedStudents.length > 0 && !canResumeExisting) {
      const duplicates = await findStudentDuplicates(normalizedUnique);
      const safeDuplicates =
        Object.keys(duplicates).length > 0
          ? duplicates
          : { email: DUPLICATE_FIELD_ERRORS.email };
      return NextResponse.json(
        { error: Object.values(safeDuplicates)[0], fieldErrors: safeDuplicates },
        { status: 409 }
      );
    }

    const storedResume = await storeResume(resumeBuffer, {
      mimeType: detectedResume.mimeType,
      ext: detectedResume.ext,
      originalName: resumeFile.name,
    });
    uploadedResumeUrl = storedResume.url;

    const effectiveCheckout = getEffectiveCheckoutAmount();
    const feeInr = effectiveCheckout.amount;

    if (canResumeExisting) {
      const existingStudent = matchedStudents[0];
      const previousResumeUrl = existingStudent.resume_url;

      const updated = await prisma.student.update({
        where: { id: existingStudent.id },
        data: {
          student_name: payload.student_name,
          college_name: payload.college_name,
          branch: payload.branch,
          mobile: normalizedUnique.mobile!,
          email: normalizedUnique.email!,
          linkedin_url: normalizedUnique.linkedin_url,
          github_url: normalizedUnique.github_url,
          technical_skills: payload.technical_skills,
          resume_url: storedResume.url,
          resume_filename: storedResume.filename,
          registration_status: "Pending",
        },
      });

      if (previousResumeUrl && previousResumeUrl !== storedResume.url) {
        await deleteResume(previousResumeUrl);
      }

      const response = NextResponse.json(
        {
          id: updated.id,
          studentId: updated.id,
          resumed: true,
          registrationStatus: updated.registration_status,
          feeInr,
          message:
            "Registration details saved. Proceed to payment to complete your enrollment.",
        },
        { status: 200 }
      );
      await attachCheckoutSessionCookie(response, request, updated.id);
      return response;
    }

    const created = await prisma.student.create({
      data: {
        student_name: payload.student_name,
        college_name: payload.college_name,
        branch: payload.branch,
        mobile: normalizedUnique.mobile!,
        email: normalizedUnique.email!,
        linkedin_url: normalizedUnique.linkedin_url,
        github_url: normalizedUnique.github_url,
        technical_skills: payload.technical_skills,
        resume_url: storedResume.url,
        resume_filename: storedResume.filename,
        registration_status: "Pending",
      },
    });

    const response = NextResponse.json(
      {
        id: created.id,
        studentId: created.id,
        resumed: false,
        registrationStatus: created.registration_status,
        feeInr,
        message:
          "Registration saved with pending payment status. Proceed to payment to confirm.",
      },
      { status: 201 }
    );
    await attachCheckoutSessionCookie(response, request, created.id);
    return response;
  } catch (error) {
    if (uploadedResumeUrl) {
      await deleteResume(uploadedResumeUrl);
    }

    const uniqueErrors = mapPrismaUniqueError(error);
    if (uniqueErrors) {
      const firstError = Object.values(uniqueErrors)[0]!;
      return NextResponse.json(
        { error: firstError, fieldErrors: uniqueErrors },
        { status: 409 }
      );
    }

    console.error("Registration error:", error);
    return NextResponse.json(
      {
        error:
          "Unable to process registration right now. Please try again later.",
      },
      { status: 500 }
    );
  }
}
