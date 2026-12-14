import { NextRequest, NextResponse } from "next/server";
import {
  PENDING_VERIFICATION_STATUSES,
  SUCCESS_PAYMENT_STATUSES,
} from "@/lib/payment-status";
import { prisma } from "@/lib/prisma";
import {
  findStudentDuplicates,
  normalizeUniqueStudentValues,
} from "@/lib/student-uniqueness";
import {
  DUPLICATE_UTR_ERROR,
  normalizeEmail,
  normalizeMobile,
  normalizeUpiUtr,
} from "@/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));

    const utr =
      typeof body?.upi_utr === "string" ? normalizeUpiUtr(body.upi_utr) : null;

    if (utr) {
      const existingUtr = await prisma.payment.findUnique({
        where: { upi_utr: utr },
        select: { id: true },
      });
      if (existingUtr) {
        return NextResponse.json({
          ok: false,
          resumable: false,
          duplicates: { upi_utr: DUPLICATE_UTR_ERROR },
        });
      }
    }

    const values = normalizeUniqueStudentValues({
      mobile: typeof body?.mobile === "string" ? body.mobile : undefined,
      email: typeof body?.email === "string" ? body.email : undefined,
      linkedin_url:
        typeof body?.linkedin_url === "string" ? body.linkedin_url : undefined,
      github_url:
        typeof body?.github_url === "string" ? body.github_url : undefined,
    });

    // If both email and mobile are provided on submit, allow resuming an unconfirmed registration
    if (values.email && values.mobile) {
      const orClauses = [
        { mobile: values.mobile },
        { email: values.email },
        ...(values.linkedin_url ? [{ linkedin_url: values.linkedin_url }] : []),
        ...(values.github_url ? [{ github_url: values.github_url }] : []),
      ];

      const matches = await prisma.student.findMany({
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
            select: { id: true, status: true },
            take: 1,
          },
        },
      });

      if (
        matches.length === 1 &&
        matches[0].registration_status !== "Confirmed" &&
        matches[0].payments.length === 0 &&
        normalizeEmail(matches[0].email) === values.email &&
        normalizeMobile(matches[0].mobile) === values.mobile
      ) {
        return NextResponse.json({
          ok: true,
          resumable: true,
          duplicates: {},
        });
      }
    }

    const duplicates = await findStudentDuplicates(values);

    return NextResponse.json({
      ok: Object.keys(duplicates).length === 0,
      resumable: false,
      duplicates,
    });
  } catch (error) {
    console.error("Unique check error:", error);
    return NextResponse.json(
      { error: "Unable to validate uniqueness right now." },
      { status: 500 }
    );
  }
}
