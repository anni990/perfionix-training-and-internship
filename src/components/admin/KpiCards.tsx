import { CalendarClock, CheckCircle2, Clock, IndianRupee, Users, XCircle } from "lucide-react";
import { AnimatedRevenueCounter } from "@/components/admin/AnimatedRevenueCounter";

interface KpiCardsProps {
  totalStudents: number;
  totalPaymentsReceived: number;
  totalSuccessfulPayments: number;
  pendingPaymentVerification: number;
  failedPaymentsCount: number;
  todaysRegistrations: number;
}

export function KpiCards({
  totalStudents,
  totalPaymentsReceived,
  totalSuccessfulPayments,
  pendingPaymentVerification,
  failedPaymentsCount,
  todaysRegistrations,
}: KpiCardsProps) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#131722] via-[#0e1118] to-[#0b0d13] p-6 shadow-lg sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-300">
              Overview
            </p>
            <h2 className="mt-1 text-base font-medium text-slate-300 sm:text-lg">
              Total Registered Students
            </h2>
            <p className="mt-2.5 text-4xl font-bold tracking-tight text-white sm:text-5xl">
              {totalStudents.toLocaleString("en-IN")}
            </p>
          </div>
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-amber-300 sm:h-16 sm:w-16">
            <Users className="h-7 w-7" strokeWidth={1.7} />
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-400">
              Total Collected Revenue
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-white">
            <AnimatedRevenueCounter value={totalPaymentsReceived} />
          </p>
          <p className="mt-1 text-xs text-slate-500">Confirmed &amp; verified payments</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-400">
              Successful Payments
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-white">
            {totalSuccessfulPayments.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-slate-500">Completed checkouts</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-400">
              Pending &amp; Failed
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-300">
              {failedPaymentsCount > 0 ? (
                <XCircle className="h-4 w-4 text-rose-400" />
              ) : (
                <Clock className="h-4 w-4" />
              )}
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-white">
            {pendingPaymentVerification.toLocaleString("en-IN")}{" "}
            <span className="text-lg font-medium text-slate-400">
              / {failedPaymentsCount.toLocaleString("en-IN")}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Pending / Failed attempts</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-400">
              Today&apos;s Registrations
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/10 text-sky-400">
              <CalendarClock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-white">
            {todaysRegistrations.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-slate-500">New in the last 24 hours</p>
        </div>
      </div>
    </div>
  );
}
