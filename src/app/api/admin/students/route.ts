import { NextRequest, NextResponse } from "next/server";
import type { PaymentStatus, Prisma } from "@prisma/client";
import { BRANCH_OPTIONS } from "@/config/program";
import { getAdminSession } from "@/lib/auth";
import { deletePaymentScreenshot, deleteResume } from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";

function buildStudentWhere(params: URLSearchParams): Prisma.StudentWhereInput {
  const search = params.get("search")?.trim();
  const college = params.get("college")?.trim();
  const branch = params.get("branch")?.trim();
  const status = params.get("status")?.trim() as PaymentStatus | undefined;

  const where: Prisma.StudentWhereInput = {};

  if (search) {
    where.OR = [
      { student_name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { mobile: { contains: search } },
    ];
  }

  if (college) {
    where.college_name = { contains: college, mode: "insensitive" };
  }

  if (branch) {
    where.branch = branch;
  }

  if (status === "Success") {
    where.payments = { some: { status: { in: ["Success", "Verified"] } } };
  } else if (status === "Failed") {
    where.payments = { some: { status: { in: ["Failed", "Rejected"] } } };
  } else if (status && ["Pending", "Verified", "Rejected"].includes(status)) {
    where.payments = { some: { status } };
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
        include: {
          payments: {
            orderBy: { created_at: "desc" },
            take: 1,
            select: {
              id: true,
              status: true,
              is_test_payment: true,
              amount: true,
              cashfree_order_id: true,
              cashfree_payment_id: true,
              payment_method: true,
              failure_reason: true,
              screenshot_url: true,
              reject_reason: true,
              created_at: true,
              completed_at: true,
              uploaded_at: true,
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

    const serializedStudents = students.map((s) => ({
      ...s,
      payments: s.payments.map((p) => ({
        ...p,
        amount: Number(p.amount),
      })),
    }));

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
      },
    });

    if (students.length === 0) {
      return NextResponse.json(
        { error: "No matching students found." },
        { status: 404 }
      );
    }

    const result = await prisma.student.deleteMany({
      where: { id: { in: students.map((s) => s.id) } },
    });

    const screenshotUrls = students.flatMap((s) =>
      s.payments.map((p) => p.screenshot_url)
    );
    await Promise.all([
      ...screenshotUrls.map((url) => deletePaymentScreenshot(url)),
      ...students.map((s) => deleteResume(s.resume_url)),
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
