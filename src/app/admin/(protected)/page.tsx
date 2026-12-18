import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { getPaymentGatewaySettings } from "@/lib/payment-gateway";
import {
  ALL_FAILED_OR_REJECTED_STATUSES,
  ALL_PENDING_STATUSES,
  SUCCESS_PAYMENT_STATUSES,
} from "@/lib/payment-status";
import { prisma } from "@/lib/prisma";
import { AdminAutoRefresh } from "@/components/admin/AdminAutoRefresh";
import { KpiCards } from "@/components/admin/KpiCards";
import { PaymentGatewayManagementCard } from "@/components/admin/PaymentGatewayManagementCard";
import { RegistrationsChart } from "@/components/admin/RegistrationsChart";
import { TasksComingSoonCard } from "@/components/admin/TasksComingSoonCard";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const now = new Date();
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const last14Days = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);
  last14Days.setHours(0, 0, 0, 0);

  const [
    totalStudents,
    successfulPaymentsAgg,
    pendingPaymentsCount,
    failedPaymentsCount,
    todaysRegistrations,
    recentRows,
    recentPending,
    gatewayConfig,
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
    prisma.payment.findMany({
      where: { status: { in: ALL_PENDING_STATUSES } },
      orderBy: { created_at: "desc" },
      take: 5,
      include: {
        student: {
          select: { student_name: true, email: true, college_name: true },
        },
      },
    }),
    getPaymentGatewaySettings(),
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

  return (
    <div className="space-y-6">
      <AdminAutoRefresh intervalMs={6000} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Dashboard</h1>
          <p className="text-sm text-slate-400">
            Track student registrations, Cashfree collected revenue, and payment statuses.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/admin/payments"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-300"
          >
            <span>View Payments</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/admin/students"
            className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/[0.08]"
          >
            View All Students
          </Link>
        </div>
      </div>

      <KpiCards
        totalStudents={totalStudents}
        totalPaymentsReceived={Number(successfulPaymentsAgg._sum.amount ?? 0)}
        totalSuccessfulPayments={successfulPaymentsAgg._count._all}
        pendingPaymentVerification={pendingPaymentsCount}
        failedPaymentsCount={failedPaymentsCount}
        todaysRegistrations={todaysRegistrations}
      />

      <PaymentGatewayManagementCard initialConfig={gatewayConfig} />

      <TasksComingSoonCard initialConfig={gatewayConfig} />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <RegistrationsChart data={dailyRegistrations} />
        </div>

        {/* Pending Queue Summary */}
        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-300" />
              <h3 className="text-base font-semibold text-white">
                Pending Payments
              </h3>
            </div>
            <Link
              href="/admin/payments"
              className="text-xs font-medium text-amber-300 hover:underline"
            >
              View all
            </Link>
          </div>

          {recentPending.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">
              No pending payments at the moment.
            </p>
          ) : (
            <ul className="divide-y divide-white/10">
              {recentPending.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">
                      {p.student.student_name}
                    </p>
                    <p className="truncate text-xs text-slate-400">
                      {p.student.email} ·{" "}
                      {p.payment_channel === "MANUAL_QR"
                        ? `Manual QR${p.upi_utr ? ` (${p.upi_utr})` : ""}`
                        : p.cashfree_order_id || p.student.college_name}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold text-amber-300">
                      ₹{Number(p.amount).toLocaleString("en-IN")}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {new Date(p.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
