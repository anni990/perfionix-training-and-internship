import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getConfiguredProgramFeeInr } from "@/lib/cashfree";
import { deletePaymentScreenshot, storePaymentScreenshot } from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";
import {
  countOccupiedSeatsInCycle,
  ensureAndLockLatestCycle,
  reconcileCycleStateTx,
  runCycleTransaction,
} from "@/lib/registration-cycles";
import {
  getStudentAuthContext,
  serializePaymentForPortal,
  unauthorizedStudentResponse,
} from "@/lib/student-auth";
import {
  detectImageSignature,
  DUPLICATE_UTR_ERROR,
  INVALID_SCREENSHOT_FORMAT_ERROR,
  MISSING_SCREENSHOT_ERROR,
  normalizeUpiUtr,
  validateScreenshotMeta,
  validateUpiUtr,
} from "@/lib/validation";

class ResubmitError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function POST(request: NextRequest) {
  const ctx = await getStudentAuthContext();
  if (!ctx) {
    return unauthorizedStudentResponse();
  }

  if (ctx.portalStatus === "APPROVED") {
    return NextResponse.json(
      { error: "Your payment is already verified and approved." },
      { status: 409 }
    );
  }

  if (ctx.portalStatus !== "REJECTED") {
    return NextResponse.json(
      {
        error:
          "Your previous payment submission is already pending verification. Duplicate submissions are not permitted.",
      },
      { status: 409 }
    );
  }

  let storedScreenshotUrl: string | null = null;

  try {
    const formData = await request.formData();
    const screenshotEntry = formData.get("payment_screenshot");
    const upiUtrRaw = String(formData.get("upi_utr") ?? "");

    if (!(screenshotEntry instanceof File) || screenshotEntry.size === 0) {
      return NextResponse.json(
        { error: MISSING_SCREENSHOT_ERROR },
        { status: 400 }
      );
    }

    const screenshotMetaErr = validateScreenshotMeta(screenshotEntry);
    if (screenshotMetaErr) {
      return NextResponse.json({ error: screenshotMetaErr }, { status: 400 });
    }

    const screenshotBuffer = Buffer.from(await screenshotEntry.arrayBuffer());
    const signature = detectImageSignature(screenshotBuffer);
    if (!signature) {
      return NextResponse.json(
        { error: INVALID_SCREENSHOT_FORMAT_ERROR },
        { status: 400 }
      );
    }

    const normalizedUtr = normalizeUpiUtr(upiUtrRaw);
    const utrErr = validateUpiUtr(upiUtrRaw);
    if (utrErr || !normalizedUtr) {
      return NextResponse.json(
        { error: utrErr || "Valid UPI Transaction ID / UTR is required." },
        { status: 400 }
      );
    }

    const existingUtr = await prisma.payment.findUnique({
      where: { upi_utr: normalizedUtr },
      select: { id: true },
    });
    if (existingUtr) {
      return NextResponse.json({ error: DUPLICATE_UTR_ERROR }, { status: 409 });
    }

    storedScreenshotUrl = await storePaymentScreenshot(screenshotBuffer, signature);
    const feeInr = getConfiguredProgramFeeInr();
    const now = new Date();

    const created = await runCycleTransaction(async (tx) => {
      const targetCycle = ctx.student.cycle_id
        ? await tx.registrationCycle.findUnique({
            where: { id: ctx.student.cycle_id },
          })
        : null;

      const cycle = targetCycle ?? (await ensureAndLockLatestCycle(tx));

      if (targetCycle) {
        // Lock the target cycle row before checking occupancy
        await tx.$queryRaw`SELECT id FROM "RegistrationCycle" WHERE id = ${targetCycle.id} FOR UPDATE`;
      }

      const otherSeats = await countOccupiedSeatsInCycle(
        tx,
        cycle.id,
        now,
        ctx.student.id
      );

      if (otherSeats.occupiedCount >= cycle.max_limit) {
        throw new ResubmitError(
          409,
          `All ${cycle.max_limit} seats for ${cycle.name} have now been filled. Please contact Perfionix AI support for assistance.`
        );
      }

      await tx.student.update({
        where: { id: ctx.student.id },
        data: {
          cycle_id: cycle.id,
          registration_status: "Pending",
          seat_reserved_until: null,
        },
      });

      const payment = await tx.payment.create({
        data: {
          student_id: ctx.student.id,
          payment_channel: "MANUAL_QR",
          payment_method: "MANUAL_QR",
          amount: feeInr,
          currency: "INR",
          status: "PENDING_VERIFICATION",
          verification_status: "PENDING",
          is_test_payment: false,
          screenshot_url: storedScreenshotUrl,
          upi_utr: normalizedUtr,
        },
      });

      await tx.paymentVerificationLog.create({
        data: {
          payment_id: payment.id,
          student_id: ctx.student.id,
          action: "RESUBMITTED",
          previous_status: "REJECTED",
          new_status: "PENDING",
          reason: `Resubmitted proof by student (UTR ${normalizedUtr})`,
        },
      });

      await reconcileCycleStateTx(tx, now);
      return payment;
    });

    return NextResponse.json(
      {
        portalStatus: "PENDING",
        payment: serializePaymentForPortal(created),
        message:
          "Updated payment proof submitted successfully. Your verification status is now Pending.",
      },
      { status: 201 }
    );
  } catch (error) {
    if (storedScreenshotUrl) {
      await deletePaymentScreenshot(storedScreenshotUrl);
    }

    if (error instanceof ResubmitError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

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
        return NextResponse.json({ error: DUPLICATE_UTR_ERROR }, { status: 409 });
      }
    }

    console.error("Student resubmit payment error:", error);
    return NextResponse.json(
      { error: "Unable to resubmit payment proof right now." },
      { status: 500 }
    );
  }
}
