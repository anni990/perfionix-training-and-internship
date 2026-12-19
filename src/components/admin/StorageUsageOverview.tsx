"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Cloud,
  Database,
  HardDrive,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import type {
  StorageUsageReport,
  UsageSeverity,
} from "@/lib/storage-usage";

const DB_SYNC_INTERVAL_MS = 10 * 1000; // 10 seconds for live MongoDB size sync

function getSeverityStyles(severity: UsageSeverity) {
  switch (severity) {
    case "critical":
      return {
        label: "Critical",
        barClass: "bg-gradient-to-r from-rose-500 to-red-500",
        badgeClass: "border-rose-500/40 bg-rose-500/15 text-rose-300",
        textClass: "text-rose-300",
      };
    case "high":
      return {
        label: "High Usage",
        barClass: "bg-gradient-to-r from-orange-400 to-amber-500",
        badgeClass: "border-orange-400/40 bg-orange-400/15 text-orange-300",
        textClass: "text-orange-300",
      };
    case "moderate":
      return {
        label: "Moderate",
        barClass: "bg-gradient-to-r from-yellow-300 to-amber-400",
        badgeClass: "border-yellow-400/40 bg-yellow-400/15 text-yellow-200",
        textClass: "text-yellow-300",
      };
    case "normal":
      return {
        label: "Normal",
        barClass: "bg-gradient-to-r from-emerald-400 to-teal-400",
        badgeClass: "border-emerald-400/35 bg-emerald-400/15 text-emerald-300",
        textClass: "text-emerald-300",
      };
    default:
      return {
        label: "Limit Unset",
        barClass: "bg-slate-600",
        badgeClass: "border-white/15 bg-white/10 text-slate-300",
        textClass: "text-slate-300",
      };
  }
}

function WarningBanner({
  percent,
  providerLabel,
}: {
  percent: number | null;
  providerLabel: string;
}) {
  if (percent === null || percent < 80) return null;

  if (percent >= 90) {
    return (
      <div
        role="alert"
        className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-200"
      >
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        <span>
          <strong>Critical ({percent.toFixed(2)}%):</strong> {providerLabel} usage has
          reached 90%+. Clean up unused records/assets or upgrade your plan immediately.
        </span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-xl border border-orange-400/40 bg-orange-950/30 p-3 text-xs text-orange-200"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-300" />
      <span>
        <strong>High Usage Warning ({percent.toFixed(2)}%):</strong> {providerLabel} usage
        has exceeded 80%. Plan capacity review is recommended.
      </span>
    </div>
  );
}

function StorageSkeletonCard() {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0e1118] p-6 space-y-4 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-white/10" />
          <div className="space-y-1.5">
            <div className="h-4 w-40 rounded bg-white/10" />
            <div className="h-3 w-28 rounded bg-white/10" />
          </div>
        </div>
        <div className="h-6 w-20 rounded-full bg-white/10" />
      </div>
      <div className="h-3 w-full rounded-full bg-white/10" />
      <div className="grid grid-cols-3 gap-3">
        <div className="h-14 rounded-xl bg-white/[0.06]" />
        <div className="h-14 rounded-xl bg-white/[0.06]" />
        <div className="h-14 rounded-xl bg-white/[0.06]" />
      </div>
    </div>
  );
}

export function StorageUsageOverview() {
  const [report, setReport] = useState<StorageUsageReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string | null>(null);

  const loadUsage = useCallback(
    async (opts: { force?: boolean; silent?: boolean } = {}) => {
      const { force = false, silent = false } = opts;
      if (force) {
        setRefreshing(true);
      } else if (!silent) {
        setLoading(true);
      }
      if (!silent) {
        setFetchError(null);
      }

      try {
        const url = force
          ? "/api/admin/storage-usage?refresh=1"
          : "/api/admin/storage-usage";
        const res = await fetch(url, { cache: "no-store" });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body.error || "Unable to load storage metrics.");
        }
        const typed = body as StorageUsageReport;
        setReport(typed);
        setLastUpdatedLabel(
          new Date(typed.updatedAt).toLocaleString("en-IN", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Asia/Kolkata",
          }) + " IST"
        );
      } catch (err) {
        if (!silent || !report) {
          setFetchError(
            err instanceof Error
              ? err.message
              : "Unable to load storage usage overview."
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [report]
  );

  useEffect(() => {
    void loadUsage({ force: false, silent: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAutoRefresh = useCallback(() => {
    return loadUsage({ force: false, silent: true });
  }, [loadUsage]);

  useAutoRefresh(handleAutoRefresh, DB_SYNC_INTERVAL_MS, true);

  const mongo = report?.mongodb;
  const cld = report?.cloudinary;
  const mongoStyles = getSeverityStyles(mongo?.severity ?? "unknown");
  const cldStyles = getSeverityStyles(cld?.severity ?? "unknown");

  return (
    <section
      aria-labelledby="storage-usage-overview-heading"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-400/10 text-cyan-300">
            <HardDrive className="h-4 w-4" />
          </div>
          <div>
            <h2
              id="storage-usage-overview-heading"
              className="text-lg font-bold tracking-tight text-white"
            >
              Storage Usage Overview
            </h2>
            <p className="text-xs text-slate-400">
              Live MongoDB DB sync every 10s · Cloudinary cache refreshes every 5
              minutes or on manual Refresh.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {lastUpdatedLabel ? (
            <span className="text-xs text-slate-400">
              Last updated: <strong className="text-slate-200">{lastUpdatedLabel}</strong>
            </span>
          ) : null}
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadUsage({ force: true, silent: false })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </div>

      {fetchError && !report ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200"
        >
          {fetchError}
        </div>
      ) : null}

      {loading && !report ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <StorageSkeletonCard />
          <StorageSkeletonCard />
        </div>
      ) : report ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* CARD 1: MONGODB DATABASE */}
          <article className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#0e1118] p-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
                    <Database className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">
                      MongoDB Database
                    </h3>
                    <p className="text-xs text-slate-400">
                      Database:{" "}
                      <span className="font-mono text-slate-200">
                        {mongo?.databaseName || "perfionix_ai"}
                      </span>{" "}
                      · Measured via <span className="font-mono">dbStats</span>
                    </p>
                  </div>
                </div>

                {mongo?.ok ? (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${mongoStyles.badgeClass}`}
                  >
                    {mongoStyles.label}
                  </span>
                ) : (
                  <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
                    Unavailable
                  </span>
                )}
              </div>

              {!mongo?.ok ? (
                <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 p-4 text-xs text-rose-200">
                  {mongo?.error || "Unable to fetch MongoDB database metrics."}
                </div>
              ) : (
                <>
                  {/* Horizontal Progress Bar */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">
                        Consumed Capacity{" "}
                        {mongo.limitSource === "env"
                          ? "(Configured Plan Limit)"
                          : "(Local / Unbounded)"}
                      </span>
                      <span className={`font-bold ${mongoStyles.textClass}`}>
                        {mongo.usedPercent !== null
                          ? `${mongo.usedPercent.toFixed(2)}%`
                          : "No Configured Limit"}
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuenow={mongo.usedPercent ?? 0}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="MongoDB storage usage"
                      className="h-3 w-full overflow-hidden rounded-full bg-[#090a0f] ring-1 ring-white/10"
                    >
                      <div
                        style={{
                          width: `${
                            mongo.usedPercent !== null
                              ? Math.max(mongo.usedPercent > 0 ? 2 : 0, Math.min(100, mongo.usedPercent))
                              : 0
                          }%`,
                        }}
                        className={`h-full rounded-full transition-all duration-700 ease-out ${mongoStyles.barClass}`}
                      />
                    </div>
                  </div>

                  {/* Breakdown Metrics */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-white/10 bg-[#090a0f] p-3">
                      <p className="text-[11px] text-slate-400">Used Storage</p>
                      <p className="mt-1 text-base font-bold text-white">
                        {mongo.usedFormatted}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        Data: {mongo.dataSizeFormatted} · Index: {mongo.indexSizeFormatted}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#090a0f] p-3">
                      <p className="text-[11px] text-slate-400">Collections &amp; Docs</p>
                      <p className="mt-1 text-base font-bold text-slate-100">
                        {mongo.collectionsCount.toLocaleString("en-IN")} /{" "}
                        {mongo.documentsCount.toLocaleString("en-IN")}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        Collections / Documents
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#090a0f] p-3">
                      <p className="text-[11px] text-slate-400">
                        {mongo.limitFormatted ? "Capacity / Remaining" : "Plan Limit"}
                      </p>
                      <p className="mt-1 text-base font-bold text-emerald-300">
                        {mongo.remainingFormatted || "Not Set"}
                      </p>
                      {mongo.limitFormatted ? (
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          Limit: {mongo.limitFormatted}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {mongo.limitSource === "unconfigured" ? (
                    <p className="rounded-xl border border-white/10 bg-[#090a0f] p-2.5 text-[11px] text-slate-400">
                      Running without a fixed quota. For hosted plans (e.g. MongoDB Atlas M0 512 MB), set{" "}
                      <span className="font-mono text-amber-300">MONGODB_STORAGE_LIMIT_MB</span>{" "}
                      in your environment to track percentage and remaining capacity.
                    </p>
                  ) : null}

                  <WarningBanner
                    percent={mongo.usedPercent}
                    providerLabel="MongoDB database"
                  />
                </>
              )}
            </div>
          </article>

          {/* CARD 2: CLOUDINARY STORAGE */}
          <article className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#0e1118] p-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/10 text-amber-300">
                    <Cloud className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Cloudinary Storage
                    </h3>
                    <p className="text-xs text-slate-400">
                      Cloud:{" "}
                      <span className="font-mono text-slate-200">
                        {cld?.cloudName || "Unconfigured"}
                      </span>{" "}
                      · Plan: <strong className="text-slate-200">{cld?.planName}</strong>
                      {cld?.billingMode === "credits" ? " (Credit System)" : ""}
                    </p>
                  </div>
                </div>

                {cld?.ok ? (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cldStyles.badgeClass}`}
                  >
                    {cldStyles.label}
                  </span>
                ) : (
                  <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
                    Unavailable
                  </span>
                )}
              </div>

              {!cld?.ok ? (
                <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 p-4 text-xs text-rose-200">
                  {cld?.error || "Unable to fetch Cloudinary usage metrics."}
                </div>
              ) : (
                <>
                  {/* Horizontal Progress Bar */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">
                        {cld.billingMode === "fixed_storage"
                          ? "Allocated Storage Consumed"
                          : "Shared Plan Credits Consumed"}
                      </span>
                      <span className={`font-bold ${cldStyles.textClass}`}>
                        {cld.usedPercent !== null ? `${cld.usedPercent.toFixed(2)}%` : "—"}
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuenow={cld.usedPercent ?? 0}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Cloudinary usage"
                      className="h-3 w-full overflow-hidden rounded-full bg-[#090a0f] ring-1 ring-white/10"
                    >
                      <div
                        style={{
                          width: `${
                            cld.usedPercent !== null
                              ? Math.max(cld.usedPercent > 0 ? 2 : 0, Math.min(100, cld.usedPercent))
                              : 0
                          }%`,
                        }}
                        className={`h-full rounded-full transition-all duration-700 ease-out ${cldStyles.barClass}`}
                      />
                    </div>
                  </div>

                  {/* Breakdown Metrics */}
                  {cld.billingMode === "fixed_storage" ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-white/10 bg-[#090a0f] p-3">
                        <p className="text-[11px] text-slate-400">Used Storage</p>
                        <p className="mt-1 text-base font-bold text-white">
                          {cld.storageUsedFormatted}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-[#090a0f] p-3">
                        <p className="text-[11px] text-slate-400">Allocated Capacity</p>
                        <p className="mt-1 text-base font-bold text-slate-100">
                          {cld.storageLimitFormatted || "Not Set"}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-[#090a0f] p-3">
                        <p className="text-[11px] text-slate-400">Remaining</p>
                        <p className="mt-1 text-base font-bold text-emerald-300">
                          {cld.storageRemainingFormatted || "—"}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-white/10 bg-[#090a0f] p-3">
                        <p className="text-[11px] text-slate-400">Storage Used</p>
                        <p className="mt-1 text-base font-bold text-white">
                          {cld.storageUsedFormatted}
                        </p>
                        {cld.storageCreditsUsed !== null ? (
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {cld.storageCreditsUsed} credits for storage
                          </p>
                        ) : null}
                      </div>
                      <div className="rounded-xl border border-white/10 bg-[#090a0f] p-3">
                        <p className="text-[11px] text-slate-400">Credits Used / Limit</p>
                        <p className="mt-1 text-base font-bold text-slate-100">
                          {cld.creditsUsed ?? 0} / {cld.creditsLimit ?? "—"}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          Shared plan credits
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-[#090a0f] p-3">
                        <p className="text-[11px] text-slate-400">Remaining Credits</p>
                        <p className="mt-1 text-base font-bold text-emerald-300">
                          {cld.creditsRemaining !== null ? cld.creditsRemaining : "—"}
                        </p>
                        {cld.resourcesCount !== null ? (
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {cld.resourcesCount} resources stored
                          </p>
                        ) : null}
                      </div>
                    </div>
                  )}

                  {cld.billingMode === "credits" ? (
                    <p className="text-[11px] text-slate-400">
                      This Cloudinary account uses a shared monthly credit quota (no fixed GB
                      storage cap). Storage size is shown independently alongside credit consumption.
                    </p>
                  ) : null}

                  <WarningBanner
                    percent={cld.usedPercent}
                    providerLabel="Cloudinary account"
                  />
                </>
              )}
            </div>
          </article>
        </div>
      ) : null}
    </section>
  );
}
