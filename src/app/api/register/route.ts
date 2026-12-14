import { NextRequest, NextResponse } from "next/server";
import {
  deletePaymentScreenshot,
  deleteResume,
  storePaymentScreenshot,
  storeResume,
} from "@/lib/cloudinary";
import {
  getConfiguredProgramFeeInr,
  getEffectiveCheckoutAmount,
  isCashfreePaymentEnabled,
} from "@/lib/cashfree";
import { attachCheckoutSessionCookie } from "@/lib/checkout-session";
import {
  PENDING_VERIFICATION_STATUSES,
  SUCCESS_PAYMENT_STATUSES,
} from "@/lib/payment-status";
import { prisma } from "@/lib/prisma";
import {
  findStudentDuplicates,
  mapPrismaUniqueError,
  normalizeUniqueStudentValues,
} from "@/lib/student-uniqueness";
import {
  detectImageSignature,
  detectResumeSignature,
  DUPLICATE_FIELD_ERRORS,
  DUPLICATE_UTR_ERROR,
  INVALID_RESUME_FORMAT_ERROR,
  INVALID_SCREENSHOT_FORMAT_ERROR,
  MISSING_RESUME_ERROR,
  MISSING_SCREENSHOT_ERROR,
  normalizeEmail,
  normalizeMobile,
  normalizeUpiUtr,
  validateRegistrationFields,
  validateResumeMeta,
  validateScreenshotMeta,
  validateUpiUtr,
} from "@/lib/validation";
import { Prisma } from "@prisma/client";

export async function POST(request: NextRequest) {
  let uploadedResumeUrl: string | null = null;
  let uploadedScreenshotUrl: string | null = null;

  try {
    const formData = await request.formData();

    const cashfreeEnabled = isCashfreePaymentEnabled();
    const expectedChannel: "MANUAL_QR" | "CASHFREE" = cashfreeEnabled
      ? "CASHFREE"
      : "MANUAL_QR";

    const rawChannel = String(formData.get("payment_channel") ?? "").trim().toUpperCase();
    if (
      (rawChannel === "MANUAL_QR" || rawChannel === "CASHFREE") &&
      rawChannel !== expectedChannel
    ) {
      return NextResponse.json(
        {
          error: cashfreeEnabled
            ? "Manual QR payment is currently disabled. Please complete payment via Cashfree Checkout."
            : "Cashfree payment gateway is currently disabled. Please complete payment via Manual QR.",
        },
        { status: 400 }
      );
    }

    const paymentChannel: "MANUAL_QR" | "CASHFREE" = expectedChannel;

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

    const rawUtr = String(formData.get("upi_utr") ?? "");
    const normalizedUtr =
      paymentChannel === "MANUAL_QR" ? normalizeUpiUtr(rawUtr) : null;

    const payload = {
      student_name: String(formData.get("student_name") ?? "").trim(),
      college_name: String(formData.get("college_name") ?? "").trim(),
      branch: String(formData.get("branch") ?? "").trim(),
      internship_course: String(formData.get("internship_course") ?? "").trim(),
      mobile: normalizeMobile(String(formData.get("mobile") ?? "")),
      email: normalizeEmail(String(formData.get("email") ?? "")),
      linkedin_url: String(formData.get("linkedin_url") ?? "").trim(),
      github_url: String(formData.get("github_url") ?? "").trim(),
      technical_skills: parsedSkills,
    };

    const fieldErrors = validateRegistrationFields(payload);

    if (paymentChannel === "MANUAL_QR") {
      const utrErr = validateUpiUtr(rawUtr);
      if (utrErr) {
        fieldErrors.upi_utr = utrErr;
      }
    }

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

    let screenshotFile: File | null = null;
    if (paymentChannel === "MANUAL_QR") {
      const screenshotEntry = formData.get("screenshot");
      if (
        !screenshotEntry ||
        !(screenshotEntry instanceof File) ||
        screenshotEntry.size === 0
      ) {
        fieldErrors.screenshot = MISSING_SCREENSHOT_ERROR;
      } else {
        const screenshotMetaErr = validateScreenshotMeta({
          size: screenshotEntry.size,
          type: screenshotEntry.type,
          name: screenshotEntry.name,
        });
        if (screenshotMetaErr) {
          fieldErrors.screenshot = screenshotMetaErr;
        } else {
          screenshotFile = screenshotEntry;
        }
      }
    }

    if (
      Object.keys(fieldErrors).length > 0 ||
      !resumeFile ||
      (paymentChannel === "MANUAL_QR" && !screenshotFile)
    ) {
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

    let screenshotBuffer: Buffer | null = null;
    let detectedImageMime: "image/jpeg" | "image/png" | "image/webp" | null =
      null;
    if (paymentChannel === "MANUAL_QR" && screenshotFile) {
      screenshotBuffer = Buffer.from(await screenshotFile.arrayBuffer());
      detectedImageMime = detectImageSignature(screenshotBuffer);
      if (!detectedImageMime) {
        return NextResponse.json(
          {
            error: INVALID_SCREENSHOT_FORMAT_ERROR,
            fieldErrors: { screenshot: INVALID_SCREENSHOT_FORMAT_ERROR },
          },
          { status: 400 }
        );
      }
    }

    // Prevent duplicate UPI Transaction ID / UTR
    if (normalizedUtr) {
      const existingUtr = await prisma.payment.findUnique({
        where: { upi_utr: normalizedUtr },
        select: { id: true },
      });
      if (existingUtr) {
        return NextResponse.json(
          {
            error: DUPLICATE_UTR_ERROR,
            fieldErrors: { upi_utr: DUPLICATE_UTR_ERROR },
          },
          { status: 409 }
        );
      }
    }

    const normalizedUnique = normalizeUniqueStudentValues(payload);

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
                  OR: [
                    {
                      is_test_payment: false,
                      status: { in: SUCCESS_PAYMENT_STATUSES },
                    },
                    {
                      payment_channel: "MANUAL_QR",
                      status: { in: PENDING_VERIFICATION_STATUSES },
                    },
                  ],
                },
                select: { id: true, status: true, payment_channel: true },
                take: 1,
              },
            },
          })
        : [];

    const hasPendingManualVerification =
      matchedStudents.length === 1 &&
      matchedStudents[0].payments.some((p) =>
        PENDING_VERIFICATION_STATUSES.includes(p.status)
      );

    if (hasPendingManualVerification) {
      return NextResponse.json(
        {
          error:
            "Your registration and payment screenshot have already been submitted and are pending admin verification.",
          fieldErrors: {
            email: "A registration with this email is already pending verification.",
          },
        },
        { status: 409 }
      );
    }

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

    const [storedResume, storedScreenshotUrl] = await Promise.all([
      storeResume(resumeBuffer, {
        mimeType: detectedResume.mimeType,
        ext: detectedResume.ext,
        originalName: resumeFile.name,
      }),
      paymentChannel === "MANUAL_QR" && screenshotBuffer && detectedImageMime
        ? storePaymentScreenshot(screenshotBuffer, detectedImageMime)
        : Promise.resolve(null),
    ]);

    uploadedResumeUrl = storedResume.url;
    uploadedScreenshotUrl = storedScreenshotUrl;

    const effectiveCheckout = getEffectiveCheckoutAmount();
    const manualFeeInr = getConfiguredProgramFeeInr();

    if (paymentChannel === "MANUAL_QR") {
      const result = await prisma.$transaction(async (tx) => {
        let student;
        let previousResumeUrl: string | null = null;

        if (canResumeExisting) {
          previousResumeUrl = matchedStudents[0].resume_url;
          student = await tx.student.update({
            where: { id: matchedStudents[0].id },
            data: {
              student_name: payload.student_name,
              college_name: payload.college_name,
              branch: payload.branch,
              internship_course: payload.internship_course,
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
        } else {
          student = await tx.student.create({
            data: {
              student_name: payload.student_name,
              college_name: payload.college_name,
              branch: payload.branch,
              internship_course: payload.internship_course,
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
        }

        const payment = await tx.payment.create({
          data: {
            student_id: student.id,
            payment_channel: "MANUAL_QR",
            payment_method: "MANUAL_QR",
            amount: manualFeeInr,
            currency: "INR",
            status: "PENDING_VERIFICATION",
            is_test_payment: false,
            screenshot_url: storedScreenshotUrl,
            upi_utr: normalizedUtr,
          },
        });

        return { student, payment, previousResumeUrl };
      });

      if (
        result.previousResumeUrl &&
        result.previousResumeUrl !== storedResume.url
      ) {
        await deleteResume(result.previousResumeUrl);
      }

      return NextResponse.json(
        {
          id: result.student.id,
          studentId: result.student.id,
          paymentId: result.payment.id,
          paymentChannel: "MANUAL_QR",
          status: "PENDING_VERIFICATION",
          message:
            "Registration submitted successfully. Your payment is pending verification. You will be notified once your payment is verified.",
        },
        { status: 201 }
      );
    }

    // Cashfree path: save/resume student with Pending status & return studentId for order creation
    if (canResumeExisting) {
      const existingStudent = matchedStudents[0];
      const previousResumeUrl = existingStudent.resume_url;

      const updated = await prisma.student.update({
        where: { id: existingStudent.id },
        data: {
          student_name: payload.student_name,
          college_name: payload.college_name,
          branch: payload.branch,
          internship_course: payload.internship_course,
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
          paymentChannel: "CASHFREE",
          resumed: true,
          registrationStatus: updated.registration_status,
          feeInr: effectiveCheckout.amount,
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
        paymentChannel: "CASHFREE",
        resumed: false,
        registrationStatus: created.registration_status,
        feeInr: effectiveCheckout.amount,
        message:
          "Registration saved with pending payment status. Proceed to payment to confirm.",
      },
      { status: 201 }
    );
    await attachCheckoutSessionCookie(response, request, created.id);
    return response;
  } catch (error) {
    await Promise.all([
      uploadedResumeUrl ? deleteResume(uploadedResumeUrl) : Promise.resolve(),
      uploadedScreenshotUrl
        ? deletePaymentScreenshot(uploadedScreenshotUrl)
        : Promise.resolve(),
    ]);

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const target = error.meta?.target;
      const targets = Array.isArray(target)
        ? target.map(String)
        : typeof target === "string"
          ? [target]
          : [];
      if (targets.some((t) => t.includes("upi_utr"))) {
        return NextResponse.json(
          {
            error: DUPLICATE_UTR_ERROR,
            fieldErrors: { upi_utr: DUPLICATE_UTR_ERROR },
          },
          { status: 409 }
        );
      }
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
