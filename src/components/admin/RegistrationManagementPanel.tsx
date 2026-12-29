"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Lock,
  PlusCircle,
  RefreshCw,
  Settings2,
  Tag,
  Unlock,
  Users,
} from "lucide-react";
import type { PricingConfigSnapshot } from "@/lib/pricing";
import type { PublicRegistrationStatus } from "@/lib/registration-cycles";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { IstDateTimePicker } from "@/components/admin/IstDateTimePicker";

interface CycleSummary {
  id: string;
  cycle_number: number;
  name: string;
  max_limit: number;
  is_open: boolean;
  manually_closed: boolean;
  next_open_at: string | null;
  next_open_at_ist: string | null;
  next_open_at_input: string;
  closed_at: string | null;
  created_at: string;
  registered_count: number;
  confirmed_count: number;
  reserved_count: number;
  available_seats: number;
  total_records: number;
}

interface CycleStudentRow {
  id: string;
  registration_id?: string | null;
  student_name: string;
  email: string;
  mobile: string;
  college_name: string;
  branch: string;
  internship_course: string | null;
  registration_status: "Pending" | "Confirmed" | "Failed";
  seat_reserved_until: string | null;
  created_at: string;
  payments: Array<{
    id: string;
    payment_channel: "MANUAL_QR" | "CASHFREE";
    status: string;
    amount: number;
    upi_utr: string | null;
    cashfree_payment_id: string | null;
  }>;
}

interface AdminRegistrationResponse {
  activeStatus: PublicRegistrationStatus;
  pricing?: PricingConfigSnapshot;
  activeNextOpenInput: string;
  cycles: CycleSummary[];
  selectedCycleId: string;
  cycleStudents: CycleStudentRow[];
}

export function RegistrationManagementPanel() {
  const [data, setData] = useState<AdminRegistrationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [limitInput, setLimitInput] = useState<string>("15");
  const [nextOpenInput, setNextOpenInput] = useState<string>("");
  const [originalPriceInput, setOriginalPriceInput] = useState<string>("999");
  const [discountedPriceInput, setDiscountedPriceInput] = useState<string>("499");
  const [marketingLabelInput, setMarketingLabelInput] = useState<string>("Limited Time Offer");
  const [discountEnabledInput, setDiscountEnabledInput] = useState<boolean>(true);
  const [newCycleName, setNewCycleName] = useState<string>("");
  const [confirmNewCycle, setConfirmNewCycle] = useState(false);

  const applyPayload = useCallback(
    (payload: AdminRegistrationResponse, syncInputs = true) => {
      setData(payload);
      if (syncInputs) {
        setLimitInput(String(payload.activeStatus.maxLimit));
        setNextOpenInput(payload.activeNextOpenInput || "");
        if (payload.pricing) {
          setOriginalPriceInput(String(payload.pricing.originalPrice));
          setDiscountedPriceInput(String(payload.pricing.discountedPrice));
          setMarketingLabelInput(payload.pricing.marketingLabel || "Limited Time Offer");
          setDiscountEnabledInput(Boolean(payload.pricing.discountEnabled));
        }
      }
    },
    []
  );

  const loadData = useCallback(
    async (cycleId?: string, silent = false) => {
      if (!silent) {
        setError(null);
      }
      try {
        const qs = cycleId ? `?cycleId=${encodeURIComponent(cycleId)}` : "";
        const res = await fetch(`/api/admin/registration${qs}`, {
          cache: "no-store",
        });
        const body = await res.json();
        if (!res.ok) {
          throw new Error(body.error || "Unable to load registration settings.");
        }
        applyPayload(body as AdminRegistrationResponse, !silent);
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load registration settings."
          );
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [applyPayload]
  );

  useEffect(() => {
    void loadData(undefined, false);
  }, [loadData]);

  const refreshRegistrationSilently = useCallback(
    () => loadData(data?.selectedCycleId, true),
    [loadData, data?.selectedCycleId]
  );

  useAutoRefresh(
    refreshRegistrationSilently,
    5000,
    !saving && !confirmNewCycle
  );

  const runMutation = async (
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/registration", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || "Unable to update registration cycle.");
      }
      applyPayload(body as AdminRegistrationResponse);
      setNotice(successMsg);
      setConfirmNewCycle(false);
      if (payload.action === "new_cycle") {
        setNewCycleName("");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update registration cycle."
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="rounded-2xl border border-white/10 bg-[#0e1118] p-6">
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
          <span>Loading Registration Management...</span>
        </div>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="rounded-2xl border border-rose-500/30 bg-[#0e1118] p-6 text-sm text-rose-200">
        {error || "Unable to load registration management."}
      </section>
    );
  }

  const { activeStatus, cycles, selectedCycleId, cycleStudents } = data;
  const selectedCycle =
    cycles.find((c) => c.id === selectedCycleId) ?? cycles[0] ?? null;

  return (
    <section
      id="registration-management"
      className="space-y-6 rounded-2xl border border-white/10 bg-[#0e1118] p-6"
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300/30 bg-amber-300/10 text-amber-300">
            <Settings2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-white">
                Registration Management
              </h2>
              <span className="rounded-md border border-white/15 bg-white/[0.05] px-2 py-0.5 text-xs font-medium text-slate-200">
                {activeStatus.cycleName} · Cycle #{activeStatus.cycleNumber}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                  activeStatus.isOpen
                    ? "border border-emerald-400/35 bg-emerald-400/15 text-emerald-300"
                    : "border border-rose-400/35 bg-rose-400/15 text-rose-300"
                }`}
              >
                {activeStatus.isOpen ? "Open (FCFS)" : "Closed"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Control FCFS seat limits, automatic IST reopening schedule, manual open/close status, and batch cycles.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={() => void loadData(selectedCycleId)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>

          {activeStatus.isOpen || !activeStatus.manuallyClosed ? (
            <button
              type="button"
              disabled={saving || activeStatus.manuallyClosed}
              onClick={() =>
                void runMutation(
                  { action: "close" },
                  "Registration manually closed."
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-45"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Close Registration</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void runMutation(
                  { action: "open" },
                  "Registration reopened for current batch."
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-45"
            >
              <Unlock className="h-3.5 w-3.5" />
              <span>Open Registration</span>
            </button>
          )}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/35 p-3 text-xs text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>{notice}</span>
        </div>
      ) : null}

      {/* Active Cycle Seat Metrics */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-[#090a0f] p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Total Registered (Active Batch)
          </p>
          <p className="mt-1.5 text-2xl font-bold text-white">
            {activeStatus.registeredCount}{" "}
            <span className="text-sm font-normal text-slate-400">
              / {activeStatus.maxLimit}
            </span>
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {activeStatus.confirmedCount} Confirmed · {activeStatus.reservedCount} Pending / Reserved
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#090a0f] p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Remaining Available Seats
          </p>
          <p
            className={`mt-1.5 text-2xl font-bold ${
              activeStatus.availableSeats === 0
                ? "text-rose-400"
                : activeStatus.availableSeats <= 3
                  ? "text-amber-300"
                  : "text-emerald-400"
            }`}
          >
            {activeStatus.availableSeats}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {activeStatus.isFull
              ? "Batch is currently full"
              : "Seats update live from PostgreSQL"}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#090a0f] p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Next Registration Opens (IST)
          </p>
          <p className="mt-1.5 text-sm font-semibold text-amber-200">
            {activeStatus.nextOpenAtIst || "Not scheduled"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {activeStatus.nextOpenAtIst
              ? "Auto-opens when IST time is reached"
              : "Set below to schedule next batch/reopening"}
          </p>
        </div>
      </div>

      {/* Controls Grid: Settings & Start New Cycle */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-white/10 bg-[#090a0f] p-4 lg:col-span-7">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <CalendarClock className="h-4 w-4 text-amber-300" />
            <span>Limit &amp; Reopening Schedule (IST)</span>
          </h3>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label
                htmlFor="max-reg-limit"
                className="block text-xs font-medium text-slate-300"
              >
                Maximum Registration Limit
              </label>
              <input
                id="max-reg-limit"
                type="number"
                min={1}
                max={1000}
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#0e1118] px-3 py-2 text-sm text-white focus:border-amber-300 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300">
                Next Opening Date &amp; Time (IST — DD/MM/YYYY · 12h AM/PM)
              </label>
              <div className="mt-1.5">
                <IstDateTimePicker
                  value={nextOpenInput}
                  onChange={setNextOpenInput}
                  allowPast={false}
                  disabled={saving}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-400">
              Entered time is interpreted as Indian Standard Time (IST · UTC+05:30).
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void runMutation(
                  {
                    action: "update_settings",
                    max_limit: Number(limitInput),
                    next_open_at_ist: nextOpenInput || "",
                  },
                  "Registration limit and schedule updated."
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>Save Settings</span>
            </button>
          </div>
        </div>

        {/* Create New Registration Cycle */}
        <div className="flex flex-col justify-between space-y-4 rounded-xl border border-white/10 bg-[#090a0f] p-4 lg:col-span-5">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <PlusCircle className="h-4 w-4 text-cyan-300" />
              <span>Start New Registration Cycle</span>
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Resets seat availability to 0 / {limitInput || 15} for a fresh batch while preserving all previous student and payment records.
            </p>

            <div className="mt-3">
              <label
                htmlFor="new-cycle-name"
                className="block text-xs font-medium text-slate-300"
              >
                New Batch Name (Optional)
              </label>
              <input
                id="new-cycle-name"
                type="text"
                placeholder={`Batch ${String(activeStatus.cycleNumber + 1).padStart(2, "0")}`}
                value={newCycleName}
                onChange={(e) => setNewCycleName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#0e1118] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          {!confirmNewCycle ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmNewCycle(true)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-400/15 px-4 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-400/25 disabled:opacity-50"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>Create New Cycle</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void runMutation(
                    {
                      action: "new_cycle",
                      name: newCycleName.trim() || undefined,
                      max_limit: Number(limitInput) || 15,
                    },
                    "New registration cycle created and opened."
                  )
                }
                className="flex-1 rounded-xl bg-cyan-400 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50"
              >
                Confirm Start Batch
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmNewCycle(false)}
                className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-slate-300 hover:bg-white/[0.08]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Promotional Pricing & Discount Configuration */}
      {(() => {
        const orig = Number(originalPriceInput);
        const disc = Number(discountedPriceInput);
        const previewPct =
          discountEnabledInput &&
          Number.isFinite(orig) &&
          orig > 0 &&
          Number.isFinite(disc) &&
          disc > 0 &&
          disc <= orig
            ? Math.round(((orig - disc) / orig) * 100)
            : 0;
        const previewSavings =
          discountEnabledInput &&
          Number.isFinite(orig) &&
          Number.isFinite(disc) &&
          orig > disc
            ? Math.round((orig - disc) * 100) / 100
            : 0;

        return (
          <div className="space-y-4 rounded-xl border border-white/10 bg-[#090a0f] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Tag className="h-4 w-4 text-emerald-300" />
                  <span>Promotional Pricing &amp; Discount Configuration</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Configure original price, discounted payable amount, and promotional label. Cashfree and QR always charge only the Final Payable amount.
                </p>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/10 bg-[#0e1118] px-3 py-2 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={discountEnabledInput}
                  onChange={(e) => setDiscountEnabledInput(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-[#090a0f] text-amber-400 focus:ring-amber-400"
                />
                <span>
                  {discountEnabledInput
                    ? "Promotional Discount Enabled"
                    : "Promotional Discount Disabled"}
                </span>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="orig-price-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Original Price (₹) *
                </label>
                <input
                  id="orig-price-input"
                  type="number"
                  min={1}
                  step="1"
                  value={originalPriceInput}
                  onChange={(e) => setOriginalPriceInput(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#0e1118] px-3 py-2 text-sm text-white focus:border-amber-300 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="disc-price-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  {discountEnabledInput
                    ? "Discounted / Payable Price (₹) *"
                    : "Payable Price (₹) *"}
                </label>
                <input
                  id="disc-price-input"
                  type="number"
                  min={1}
                  step="1"
                  value={discountedPriceInput}
                  onChange={(e) => setDiscountedPriceInput(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#0e1118] px-3 py-2 text-sm text-white focus:border-amber-300 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="marketing-label-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Marketing Label
                </label>
                <input
                  id="marketing-label-input"
                  type="text"
                  maxLength={80}
                  disabled={!discountEnabledInput}
                  placeholder="Limited Time Offer"
                  value={marketingLabelInput}
                  onChange={(e) => setMarketingLabelInput(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#0e1118] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-300 focus:outline-none disabled:opacity-50"
                />
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#0e1118] p-3">
                <span className="text-[11px] font-medium text-slate-400">
                  Live Discount Preview
                </span>
                {discountEnabledInput ? (
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400 line-through">
                      ₹{Number.isFinite(orig) ? orig : 0}
                    </span>
                    <span className="text-base font-bold text-amber-300">
                      ₹{Number.isFinite(disc) ? disc : 0}
                    </span>
                    <span className="rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      {previewPct}% OFF
                    </span>
                  </div>
                ) : (
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-base font-bold text-amber-300">
                      ₹{Number.isFinite(disc) ? disc : 0}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Standard Pricing
                    </span>
                  </div>
                )}
                {discountEnabledInput && previewSavings > 0 ? (
                  <span className="mt-0.5 text-[11px] text-emerald-300">
                    Saves ₹{previewSavings} · {marketingLabelInput || "Limited Time Offer"}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-400">
                Existing pending or completed payment records retain their original amounts.
              </p>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (!Number.isFinite(orig) || orig <= 0) {
                    setError("Original Price must be greater than zero.");
                    return;
                  }
                  if (!Number.isFinite(disc) || disc <= 0) {
                    setError("Discounted / Payable Price must be greater than zero.");
                    return;
                  }
                  if (discountEnabledInput && disc > orig) {
                    setError(
                      "Discounted Price cannot exceed Original Price when promotional pricing is enabled."
                    );
                    return;
                  }
                  void runMutation(
                    {
                      action: "update_pricing",
                      originalPrice: orig,
                      discountedPrice: disc,
                      discountEnabled: discountEnabledInput,
                      marketingLabel: marketingLabelInput.trim() || "Limited Time Offer",
                    },
                    "Promotional pricing configuration updated."
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>Save Pricing</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Registration Cycles History + Per-Cycle Students */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#090a0f] lg:col-span-6">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <h3 className="text-sm font-semibold text-white">
              Registration Cycles ({cycles.length})
            </h3>
            <span className="text-[11px] text-slate-400">
              Select a cycle to inspect students
            </span>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.06]">
            {cycles.map((c) => {
              const isSelected = c.id === selectedCycle?.id;
              return (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-3 px-4 py-3 text-xs transition ${
                    isSelected ? "bg-white/[0.05]" : "hover:bg-white/[0.02]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">
                        {c.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        #{c.cycle_number}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          c.id === activeStatus.cycleId && activeStatus.isOpen
                            ? "bg-emerald-400/15 text-emerald-300"
                            : "bg-white/10 text-slate-400"
                        }`}
                      >
                        {c.id === activeStatus.cycleId && activeStatus.isOpen
                          ? "Active"
                          : "Closed"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Occupied: {c.registered_count}/{c.max_limit} · Available:{" "}
                      {c.available_seats} · Records: {c.total_records}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void loadData(c.id)}
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      isSelected
                        ? "border-amber-300/50 bg-amber-300/15 text-amber-200"
                        : "border-white/15 bg-white/[0.04] text-slate-300 hover:border-white/30"
                    }`}
                  >
                    {isSelected ? "Viewing" : "View Students"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#090a0f] lg:col-span-6">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-amber-300" />
              <h3 className="text-sm font-semibold text-white">
                {selectedCycle ? `${selectedCycle.name} Students` : "Cycle Students"} (
                {cycleStudents.length})
              </h3>
            </div>
            {selectedCycle ? (
              <Link
                href={`/admin/students?cycleId=${encodeURIComponent(selectedCycle.id)}`}
                className="text-[11px] font-medium text-amber-300 hover:underline"
              >
                Open in Students Table
              </Link>
            ) : null}
          </div>

          <div className="max-h-72 overflow-y-auto">
            {cycleStudents.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-400">
                No students registered in this cycle yet.
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {cycleStudents.map((st, idx) => (
                  <li
                    key={st.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-white">
                        {idx + 1}. {st.student_name}
                        {st.registration_id ? (
                          <span className="ml-2 font-mono text-[10px] text-cyan-300">
                            ({st.registration_id})
                          </span>
                        ) : null}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">
                        {st.email} · {st.mobile}
                        {st.internship_course ? ` · ${st.internship_course}` : ""}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        st.registration_status === "Confirmed"
                          ? "bg-emerald-400/15 text-emerald-300"
                          : st.registration_status === "Failed"
                            ? "bg-rose-400/15 text-rose-300"
                            : "bg-amber-400/15 text-amber-200"
                      }`}
                    >
                      {st.registration_status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
