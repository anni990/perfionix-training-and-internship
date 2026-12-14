import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  ALL_FAILED_OR_REJECTED_STATUSES,
  ALL_PENDING_STATUSES,
  SUCCESS_PAYMENT_STATUSES,
} from "@/lib/payment-status";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const last14Days = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);
    last14Days.setHours(0, 0, 0, 0);

    const [
      totalStudents,
      successfulPaymentsAgg,
      pendingPaymentsCount,
      failedPaymentsCount,
      todayRegistrations,
      recentRows,
    ] = await Promise.all([
      prisma.student.count(),
      prisma.payment.aggregate({
        where: { status: { in: SUCCESS_PAYMENT_STATUSES } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      prisma.payment.count({ where: { status: { in: ALL_PENDING_STATUSES } } }),
      prisma.payment.count({
        where: { status: { in: ALL_FAILED_OR_REJECTED_STATUSES } },
      }),
      prisma.student.count({ where: { created_at: { gte: last24h } } }),
      prisma.student.findMany({
        where: { created_at: { gte: last14Days } },
        select: { created_at: true },
        orderBy: { created_at: "asc" },
      }),
    ]);

    const dailyMap = new Map<string, number>();
    for (let i = 0; i < 14; i++) {
      const d = new Date(last14Days.getTime() + i * 24 * 60 * 60 * 1000);
      dailyMap.set(d.toISOString().slice(0, 10), 0);
    }
    for (const row of recentRows) {
      const key = row.created_at.toISOString().slice(0, 10);
      if (dailyMap.has(key)) {
        dailyMap.set(key, (dailyMap.get(key) ?? 0) + 1);
      }
    }

    const dailyRegistrations = Array.from(dailyMap.entries()).map(([date, count]) => ({
      date,
      count,
    }));

    return NextResponse.json({
      totalStudents,
      totalPaymentsReceived: Number(successfulPaymentsAgg._sum.amount ?? 0),
      totalSuccessfulPayments: successfulPaymentsAgg._count._all,
      pendingPaymentVerification: pendingPaymentsCount,
      failedPaymentsCount,
      todaysRegistrations: todayRegistrations,
      dailyRegistrations,
    });
  } catch (error) {
    console.error("Dashboard KPI error:", error);
    return NextResponse.json(
      { error: "Unable to load dashboard metrics." },
      { status: 500 }
    );
  }
}
