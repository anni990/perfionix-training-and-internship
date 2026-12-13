import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function buildStatusFilter(status?: string): Prisma.PaymentWhereInput {
  if (status === "Success") {
    return { status: { in: ["Success", "Verified"] } };
  }
  if (status === "Failed") {
    return { status: { in: ["Failed", "Rejected"] } };
  }
  if (status === "Pending") {
    return { status: "Pending" };
  }
  if (status === "Verified" || status === "Rejected") {
    return { status };
  }
  return {};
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
    const status = params.get("status")?.trim();
    const search = params.get("search")?.trim();

    const searchWhere: Prisma.PaymentWhereInput = search
      ? {
          OR: [
            { cashfree_order_id: { contains: search, mode: "insensitive" } },
            { cashfree_payment_id: { contains: search, mode: "insensitive" } },
            {
              student: {
                OR: [
                  { student_name: { contains: search, mode: "insensitive" } },
                  { email: { contains: search, mode: "insensitive" } },
                  { mobile: { contains: search } },
                ],
              },
            },
          ],
        }
      : {};

    const where: Prisma.PaymentWhereInput = {
      ...searchWhere,
      ...buildStatusFilter(status),
    };

    const [
      total,
      payments,
      pendingCount,
      successCount,
      failedCount,
      globalRevenueAgg,
      globalSuccessCount,
      globalPendingCount,
      globalFailedCount,
    ] = await Promise.all([
      prisma.payment.count({ where }),
      prisma.payment.findMany({
        where,
        include: {
          student: {
            select: {
              id: true,
              student_name: true,
              email: true,
              mobile: true,
              college_name: true,
              branch: true,
              registration_status: true,
            },
          },
        },
        orderBy: { created_at: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.payment.count({ where: { ...searchWhere, status: "Pending" } }),
      prisma.payment.count({
        where: { ...searchWhere, status: { in: ["Success", "Verified"] } },
      }),
      prisma.payment.count({
        where: { ...searchWhere, status: { in: ["Failed", "Rejected"] } },
      }),
      prisma.payment.aggregate({
        where: { status: { in: ["Success", "Verified"] } },
        _sum: { amount: true },
      }),
      prisma.payment.count({
        where: { status: { in: ["Success", "Verified"] } },
      }),
      prisma.payment.count({ where: { status: "Pending" } }),
      prisma.payment.count({
        where: { status: { in: ["Failed", "Rejected"] } },
      }),
    ]);

    const serializedPayments = payments.map((p) => ({
      ...p,
      amount: Number(p.amount),
    }));

    return NextResponse.json({
      payments: serializedPayments,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      counts: {
        all: pendingCount + successCount + failedCount,
        Success: successCount,
        Pending: pendingCount,
        Failed: failedCount,
      },
      summary: {
        totalSuccessfulPayments: globalSuccessCount,
        totalCollectedRevenue: Number(globalRevenueAgg._sum.amount ?? 0),
        pendingPayments: globalPendingCount,
        failedPayments: globalFailedCount,
      },
    });
  } catch (error) {
    console.error("Admin payments fetch error:", error);
    return NextResponse.json(
      { error: "Unable to load payment records." },
      { status: 500 }
    );
  }
}
