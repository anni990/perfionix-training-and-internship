import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { BRANCH_OPTIONS } from "@/config/program";
import { getAdminSession } from "@/lib/auth";
import { deletePaymentScreenshot, deleteProfileImage, deleteResume } from "@/lib/cloudinary";
import {
  ALL_FAILED_OR_REJECTED_STATUSES,
  ALL_PENDING_STATUSES,
  FAILED_PAYMENT_STATUSES,
  PENDING_VERIFICATION_STATUSES,
  REJECTED_PAYMENT_STATUSES,
  SUCCESS_PAYMENT_STATUSES,
  VERIFIED_PAYMENT_STATUSES,
} from "@/lib/payment-status";
import { prisma } from "@/lib/prisma";
import { reconcileCycleStateTx, runCycleTransaction } from "@/lib/registration-cycles";

function buildStudentWhere(params: URLSearchParams): Prisma.StudentWhereInput {
  const search = params.get("search")?.trim();
  const college = params.get("college")?.trim();
  const branch = params.get("branch")?.trim();
  const status = params.get("status")?.trim();
  const channel = params.get("channel")?.trim();
  const cycleId = params.get("cycleId")?.trim();

  const where: Prisma.StudentWhereInput = {};

  if (cycleId) {
    where.cycle_id = cycleId;
  }

  if (search) {
    where.OR = [
      { registration_id: { contains: search, mode: "insensitive" } },
      { student_name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { mobile: { contains: search } },
      {
        payments: {
          some: {
            OR: [
              { upi_utr: { contains: search, mode: "insensitive" } },
              { cashfree_order_id: { contains: search, mode: "insensitive" } },
              { cashfree_payment_id: { contains: search, mode: "insensitive" } },
            ],
          },
        },
      },
    ];
  }

  if (college) {
    where.college_name = { contains: college, mode: "insensitive" };
  }

  if (branch) {
    where.branch = branch;
  }

  const paymentSome: Prisma.PaymentWhereInput = {};
  if (channel === "MANUAL_QR" || channel === "CASHFREE") {
    paymentSome.payment_channel = channel;
  }

  if (status === "PENDING_VERIFICATION") {
    paymentSome.status = { in: PENDING_VERIFICATION_STATUSES };
  } else if (status === "VERIFIED") {
    paymentSome.status = { in: VERIFIED_PAYMENT_STATUSES };
  } else if (status === "REJECTED") {
    paymentSome.status = { in: REJECTED_PAYMENT_STATUSES };
  } else if (status === "FAILED") {
    paymentSome.status = { in: FAILED_PAYMENT_STATUSES };
  } else if (status === "Success" || status === "SUCCESS") {
    paymentSome.status = { in: SUCCESS_PAYMENT_STATUSES };
  } else if (status === "Pending" || status === "PENDING") {
    paymentSome.status = { in: ALL_PENDING_STATUSES };
  } else if (status === "Failed") {
    paymentSome.status = { in: ALL_FAILED_OR_REJECTED_STATUSES };
  }

  if (Object.keys(paymentSome).length > 0) {
    where.payments = { some: paymentSome };
  }

  return where;
}

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const params = request.nextUrl.searchParams;
    const page = Math.max(1, Number(params.get("page") || "1") || 1);
    const limit = Math.min(50, Math.max(5, Number(params.get("limit") || "15") || 15));
    const where = buildStudentWhere(params);

    const [total, students, colleges, dbBranches] = await Promise.all([
      prisma.student.count({ where }),
      prisma.student.findMany({
        where,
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
          profile_image_updated_at: true,
          registration_status: true,
          created_at: true,
          payments: {
            orderBy: { created_at: "desc" },
            take: 1,
            select: {
              id: true,
              payment_channel: true,
              status: true,
              verification_status: true,
              reconciliation_required: true,
              reconciliation_note: true,
              is_test_payment: true,
              amount: true,
              currency: true,
              cashfree_order_id: true,
              cashfree_payment_id: true,
              upi_utr: true,
              payment_method: true,
              failure_reason: true,
              screenshot_url: true,
              reject_reason: true,
              verified_by: true,
              created_at: true,
              completed_at: true,
              uploaded_at: true,
              verified_at: true,
            },
          },
        },
        orderBy: { created_at: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.student.findMany({
        distinct: ["college_name"],
        select: { college_name: true },
        orderBy: { college_name: "asc" },
      }),
      prisma.student.findMany({
        distinct: ["branch"],
        select: { branch: true },
        orderBy: { branch: "asc" },
      }),
    ]);

    const branchSet = new Set<string>(
      BRANCH_OPTIONS.filter((b) => b !== "Other")
    );
    for (const row of dbBranches) {
      if (row.branch) branchSet.add(row.branch);
    }

    const serializedStudents = students.map((s) => {
      const ts = s.profile_image_updated_at?.getTime();
      const imgUrl = s.profile_image_url
        ? `${s.profile_image_url}${s.profile_image_url.includes("?") ? "&" : "?"}v=${ts ?? ""}`
        : null;
      return {
        ...s,
        profile_image_url: imgUrl,
        profile_image_updated_at: s.profile_image_updated_at?.toISOString() ?? null,
        payments: s.payments.map((p) => ({
          ...p,
          amount: Number(p.amount),
        })),
      };
    });

    return NextResponse.json({
      students: serializedStudents,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      colleges: colleges.map((c) => c.college_name),
      branches: Array.from(branchSet),
    });
  } catch (error) {
    console.error("Admin students fetch error:", error);
    return NextResponse.json(
      { error: "Unable to load registered students." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const ids = Array.isArray(body?.ids)
      ? body.ids.filter((id: unknown): id is string => typeof id === "string" && id.trim().length > 0)
      : [];

    if (ids.length === 0) {
      return NextResponse.json(
        { error: "Select at least one student to delete." },
        { status: 400 }
      );
    }

    const students = await prisma.student.findMany({
      where: { id: { in: ids } },
      include: {
        payments: { select: { screenshot_url: true } },
        doubts: { select: { screenshot_url: true } },
      },
    });

    if (students.length === 0) {
      return NextResponse.json(
        { error: "No matching students found." },
        { status: 404 }
      );
    }

    const result = await runCycleTransaction(async (tx) => {
      const deleted = await tx.student.deleteMany({
        where: { id: { in: students.map((s) => s.id) } },
      });
      await reconcileCycleStateTx(tx, new Date());
      return deleted;
    });

    const screenshotUrls = [
      ...students.flatMap((s) => s.payments.map((p) => p.screenshot_url)),
      ...students.flatMap((s) => s.doubts.map((d) => d.screenshot_url)),
    ];
    await Promise.all([
      ...screenshotUrls.map((url) => deletePaymentScreenshot(url)),
      ...students.map((s) => deleteResume(s.resume_url)),
      ...students.map((s) =>
        deleteProfileImage(s.profile_image_public_id, s.profile_image_url)
      ),
    ]);

    return NextResponse.json({ ok: true, deletedCount: result.count });
  } catch (error) {
    console.error("Bulk delete students error:", error);
    return NextResponse.json(
      { error: "Unable to delete selected students." },
      { status: 500 }
    );
  }
}
