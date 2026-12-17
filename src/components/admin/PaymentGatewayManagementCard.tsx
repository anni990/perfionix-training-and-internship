"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Loader2,
  QrCode,
  RefreshCw,
  Wifi,
} from "lucide-react";
import { GATEWAY_BROADCAST_CHANNEL } from "@/components/public/DeploymentVersionGuard";
import type { AdminPaymentGatewayConfig } from "@/lib/payment-gateway";

export function PaymentGatewayManagementCard({
  initialConfig,
}: {
  initialConfig: AdminPaymentGatewayConfig;
}) {
  const [config, setConfig] = useState<AdminPaymentGatewayConfig>(initialConfig);
  const [syncState, setSyncState] = useState<"synced" | "syncing" | "error">("synced");
  const [toggling, setToggling] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isCashfree = config.activePaymentGateway === "CASHFREE";

  const broadcastConfig = useCallback((updated: AdminPaymentGatewayConfig) => {
    try {
      if (typeof BroadcastChannel === "undefined") return;
      const channel = new BroadcastChannel(GATEWAY_BROADCAST_CHANNEL);
      channel.postMessage({
        type: "GATEWAY_CONFIG_UPDATED",
        config: {
          activePaymentGateway: updated.activePaymentGateway,
          cashfreeEnabled: updated.cashfreeEnabled,
          configVersion: updated.configVersion,
          updatedAt: updated.updatedAt,
          appVersion: updated.appVersion,
        },
      });
      channel.close();
    } catch {
      // ignore BroadcastChannel unsupported errors
    }
  }, []);

  const refreshConfig = useCallback(async (silent = false) => {
    if (!silent) {
      setSyncState("syncing");
      setError(null);
    }
    try {
      const res = await fetch("/api/admin/settings/payment-gateway", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      const body = (await res.json().catch(() => ({}))) as AdminPaymentGatewayConfig & {
        error?: string;
      };
      if (!res.ok || !body.activePaymentGateway) {
        throw new Error(body.error || "Unable to fetch payment gateway configuration.");
      }
      setConfig(body);
      setSyncState("synced");
    } catch (err) {
      setSyncState("error");
      if (!silent) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not refresh payment gateway configuration."
        );
      }
    }
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void refreshConfig(true);
    }, 10_000);
    return () => window.clearInterval(interval);
  }, [refreshConfig]);

  const handleToggle = async () => {
    if (toggling) return;
    const nextGateway = isCashfree ? "QR" : "CASHFREE";
    setToggling(true);
    setSyncState("syncing");
    setNotice(null);
    setError(null);

    try {
      const res = await fetch("/api/admin/settings/payment-gateway", {
        method: "PATCH",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-cache",
        },
        body: JSON.stringify({ activePaymentGateway: nextGateway }),
      });

      const body = (await res.json().catch(() => ({}))) as AdminPaymentGatewayConfig & {
        error?: string;
      };

      if (!res.ok || !body.activePaymentGateway) {
        throw new Error(body.error || "Failed to update active payment gateway.");
      }

      setConfig(body);
      setSyncState("synced");
      broadcastConfig(body);
      setNotice(
        body.activePaymentGateway === "CASHFREE"
          ? `Switched to Cashfree Payment Gateway (v${body.configVersion}). Open registration tabs will synchronize automatically.`
          : `Switched to QR Code Payment Gateway (v${body.configVersion}). Open registration tabs will synchronize automatically.`
      );
    } catch (err) {
      setSyncState("error");
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update payment gateway configuration."
      );
    } finally {
      setToggling(false);
    }
  };

  return (
    <section
      aria-labelledby="payment-gateway-management-heading"
      className="rounded-2xl border border-white/10 bg-[#0e1118] p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="payment-gateway-management-heading"
              className="text-lg font-bold text-white"
            >
              Payment Gateway Management
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                isCashfree
                  ? "border-amber-400/35 bg-amber-400/15 text-amber-300"
                  : "border-cyan-400/35 bg-cyan-400/15 text-cyan-200"
              }`}
            >
              {isCashfree ? (
                <CreditCard className="h-3.5 w-3.5" />
              ) : (
                <QrCode className="h-3.5 w-3.5" />
              )}
              <span>
                {isCashfree
                  ? "Cashfree Payment Gateway"
                  : "QR Code Payment Gateway"}
              </span>
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Switch the active payment gateway globally without redeploying. Active registration tabs auto-sync within seconds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void refreshConfig(false)}
            disabled={syncState === "syncing" || toggling}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                syncState === "syncing" ? "animate-spin text-amber-300" : ""
              }`}
            />
            <span>Refresh Configuration</span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={isCashfree}
            aria-label="Toggle active payment gateway between Cashfree and QR Code"
            disabled={toggling}
            onClick={() => void handleToggle()}
            className={`inline-flex items-center gap-3 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-60 ${
              isCashfree
                ? "border-amber-400/40 bg-amber-400/15 text-amber-200 hover:bg-amber-400/20"
                : "border-cyan-400/40 bg-cyan-400/15 text-cyan-200 hover:bg-cyan-400/20"
            }`}
          >
            {toggling ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  isCashfree ? "bg-amber-400" : "bg-slate-700"
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-slate-950 transition-transform ${
                    isCashfree ? "translate-x-4.5" : "translate-x-1"
                  }`}
                />
              </span>
            )}
            <span>
              {toggling
                ? "Updating Gateway..."
                : isCashfree
                  ? "ON · Cashfree Active"
                  : "OFF · QR Code Active"}
            </span>
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#090a0f]/75 p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">
            Active Gateway
          </p>
          <p className="mt-1 text-sm font-semibold text-white">
            {isCashfree ? "Cashfree Payment Gateway" : "QR Code Payment Gateway"}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#090a0f]/75 p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">
            Synchronization Status
          </p>
          <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
            <Wifi
              className={`h-3.5 w-3.5 ${
                syncState === "error"
                  ? "text-rose-400"
                  : syncState === "syncing"
                    ? "text-amber-300"
                    : "text-emerald-400"
              }`}
            />
            <span
              className={
                syncState === "error"
                  ? "text-rose-300"
                  : syncState === "syncing"
                    ? "text-amber-300"
                    : "text-emerald-300"
              }
            >
              {syncState === "error"
                ? "Sync Issue"
                : syncState === "syncing"
                  ? "Synchronizing..."
                  : "Synchronized · Live"}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#090a0f]/75 p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">
            Config &amp; Build Version
          </p>
          <p className="mt-1 font-mono text-sm font-semibold text-cyan-200">
            v{config.configVersion}{" "}
            <span className="text-xs font-normal text-slate-400">
              ({config.appVersion})
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#090a0f]/75 p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">
            Last Updated
          </p>
          <p className="mt-1 text-xs font-medium text-slate-200">
            {new Date(config.updatedAt).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
              dateStyle: "medium",
              timeStyle: "short",
            })}{" "}
            IST
          </p>
          {config.updatedBy ? (
            <p className="mt-0.5 truncate text-[11px] text-slate-400">
              By {config.updatedBy}
            </p>
          ) : null}
        </div>
      </div>

      {notice ? (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{notice}</span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-3 text-xs text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      ) : null}
    </section>
  );
}
