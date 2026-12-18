import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { getAdminSession } from "@/lib/auth";
import { isCashfreeGatewayActive } from "@/lib/payment-gateway";
import { getPublicRegistrationStatus } from "@/lib/registration-cycles";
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

function buildPaymentWhere(
  filter: string | undefined,
  channel: string | undefined,
  status: string | undefined,
  searchWhere: Prisma.PaymentWhereInput
): Prisma.PaymentWhereInput {
  const where: Prisma.PaymentWhereInput = { ...searchWhere };

  if (filter === "manual_qr" || channel === "MANUAL_QR") {
    where.payment_channel = "MANUAL_QR";
  } else if (filter === "cashfree" || channel === "CASHFREE") {
    where.payment_channel = "CASHFREE";
  }

  if (filter === "pending_verification" || status === "PENDING_VERIFICATION") {
    where.verification_status = "PENDING";
    where.status = { notIn: FAILED_PAYMENT_STATUSES };
  } else if (filter === "verified" || filter === "approved" || status === "VERIFIED" || status === "APPROVED") {
    where.verification_status = "APPROVED";
  } else if (filter === "rejected" || status === "REJECTED") {
    where.verification_status = "REJECTED";
  } else if (filter === "failed" || status === "FAILED") {
    where.status = { in: FAILED_PAYMENT_STATUSES };
  } else if (filter === "success" || status === "Success") {
    where.status = { in: SUCCESS_PAYMENT_STATUSES };
  } else if (status === "Pending") {
    where.status = { in: ALL_PENDING_STATUSES };
  } else if (status === "Failed") {
    where.status = { in: ALL_FAILED_OR_REJECTED_STATUSES };
  }

  return where;
}

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    if (await isCashfreeGatewayActive()) {
      await getPublicRegistrationStatus().catch(() => {});
    }

    const params = request.nextUrl.searchParams;
    const page = Math.max(1, Number(params.get("page") || "1") || 1);
    const limit = Math.min(50, Math.max(5, Number(params.get("limit") || "15") || 15));
    const filter = params.get("filter")?.trim();
    const channel = params.get("channel")?.trim();
    const status = params.get("status")?.trim();
    const search = params.get("search")?.trim();

    const searchWhere: Prisma.PaymentWhereInput = search
      ? {
          OR: [
            { cashfree_order_id: { contains: search, mode: "insensitive" } },
            { cashfree_payment_id: { contains: search, mode: "insensitive" } },
            { upi_utr: { contains: search, mode: "insensitive" } },
            {
              student: {
                OR: [
                  { id: { contains: search, mode: "insensitive" } },
                  { registration_id: { contains: search, mode: "insensitive" } },
                  { student_name: { contains: search, mode: "insensitive" } },
                  { email: { contains: search, mode: "insensitive" } },
                  { mobile: { contains: search } },
                ],
              },
            },
          ],
        }
      : {};

    const where = buildPaymentWhere(filter, channel, status, searchWhere);

    const [
      total,
      payments,
      allCount,
      manualQrCount,
      cashfreeCount,
      pendingVerificationCount,
      verifiedCount,
      rejectedCount,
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
              registration_id: true,
              student_name: true,
              email: true,
              mobile: true,
              college_name: true,
              branch: true,
              internship_course: true,
              registration_status: true,
              created_at: true,
            },
          },
          notifications: {
            select: {
              id: true,
              event_type: true,
              status: true,
              created_at: true,
            },
            orderBy: { created_at: "desc" },
            take: 1,
          },
        },
        orderBy: { created_at: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.payment.count({ where: searchWhere }),
      prisma.payment.count({
        where: { ...searchWhere, payment_channel: "MANUAL_QR" },
      }),
      prisma.payment.count({
        where: { ...searchWhere, payment_channel: "CASHFREE" },
      }),
      prisma.payment.count({
        where: {
          ...searchWhere,
          verification_status: "PENDING",
          status: { notIn: FAILED_PAYMENT_STATUSES },
        },
      }),
      prisma.payment.count({
        where: { ...searchWhere, verification_status: "APPROVED" },
      }),
      prisma.payment.count({
        where: { ...searchWhere, verification_status: "REJECTED" },
      }),
      prisma.payment.count({
        where: { ...searchWhere, status: { in: FAILED_PAYMENT_STATUSES } },
      }),
      prisma.payment.aggregate({
        where: { verification_status: "APPROVED", is_test_payment: false },
        _sum: { amount: true },
      }),
      prisma.payment.count({
        where: { verification_status: "APPROVED" },
      }),
      prisma.payment.count({
        where: {
          verification_status: "PENDING",
          status: { notIn: FAILED_PAYMENT_STATUSES },
        },
      }),
      prisma.payment.count({
        where: {
          OR: [
            { verification_status: "REJECTED" },
            { status: { in: FAILED_PAYMENT_STATUSES } },
          ],
        },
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
        all: allCount,
        manual_qr: manualQrCount,
        cashfree: cashfreeCount,
        pending_verification: pendingVerificationCount,
        verified: verifiedCount,
        rejected: rejectedCount,
        failed: failedCount,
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
