"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ListChecks,
  Loader2,
  RefreshCw,
} from "lucide-react";
import type { TasksComingSoonConfig } from "@/lib/payment-gateway";
import { TRAINING_BROADCAST_CHANNEL } from "@/lib/student-portal";

export function TasksComingSoonCard({
  initialConfig,
}: {
  initialConfig: TasksComingSoonConfig;
}) {
  const [config, setConfig] = useState<TasksComingSoonConfig>(initialConfig);
  const [syncState, setSyncState] = useState<"synced" | "syncing" | "error">("synced");
  const [toggling, setToggling] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isEnabled = config.tasksComingSoonMode;

  const broadcastTrainingUpdate = useCallback(() => {
    try {
      if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
        return;
      }
      const channel = new BroadcastChannel(TRAINING_BROADCAST_CHANNEL);
      channel.postMessage({ type: "TRAINING_UPDATED", ts: Date.now() });
      channel.close();
    } catch {
      // Ignore BroadcastChannel unsupported environments
    }
  }, []);

  const refreshConfig = useCallback(async (silent = false) => {
    if (!silent) {
      setSyncState("syncing");
      setError(null);
    }
    try {
      const res = await fetch("/api/admin/settings/tasks-mode", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      const body = (await res.json().catch(() => ({}))) as TasksComingSoonConfig & {
        error?: string;
      };
      if (!res.ok || typeof body.tasksComingSoonMode !== "boolean") {
        throw new Error(body.error || "Unable to fetch Tasks Coming Soon settings.");
      }
      setConfig(body);
      setSyncState("synced");
    } catch (err) {
      setSyncState("error");
      if (!silent) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not refresh Tasks Coming Soon settings."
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
    const nextEnabled = !isEnabled;
    setToggling(true);
    setSyncState("syncing");
    setNotice(null);
    setError(null);

    try {
      const res = await fetch("/api/admin/settings/tasks-mode", {
        method: "PATCH",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-cache",
        },
        body: JSON.stringify({ tasksComingSoonMode: nextEnabled }),
      });

      const body = (await res.json().catch(() => ({}))) as TasksComingSoonConfig & {
        error?: string;
      };

      if (!res.ok || typeof body.tasksComingSoonMode !== "boolean") {
        throw new Error(body.error || "Failed to update Tasks Coming Soon Mode.");
      }

      setConfig(body);
      setSyncState("synced");
      broadcastTrainingUpdate();
      setNotice(
        body.tasksComingSoonMode
          ? "Tasks Coming Soon Mode enabled. Student Tasks submenus and APIs are now restricted."
          : "Tasks Coming Soon Mode disabled. Full student Tasks access has been restored."
      );
    } catch (err) {
      setSyncState("error");
      setError(
        err instanceof Error
          ? err.message
          : "Failed to update Tasks Coming Soon Mode."
      );
    } finally {
      setToggling(false);
    }
  };

  const formattedUpdatedAt = new Date(config.updatedAt).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  return (
    <section className="rounded-2xl border border-white/10 bg-[#0e1118] p-5 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-400/10 text-cyan-300">
              {isEnabled ? (
                <Clock className="h-4 w-4" />
              ) : (
                <ListChecks className="h-4 w-4" />
              )}
            </span>
            <h2 className="text-base font-bold text-white sm:text-lg">
              Tasks Coming Soon Mode
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                isEnabled
                  ? "border-amber-400/35 bg-amber-400/10 text-amber-200"
                  : "border-emerald-400/35 bg-emerald-400/10 text-emerald-200"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isEnabled ? "bg-amber-400" : "bg-emerald-400"
                }`}
              />
              {isEnabled ? "ON · Student Tasks Restricted" : "OFF · Normal Student Access"}
            </span>
          </div>

          <p className="text-xs leading-relaxed text-slate-400 sm:text-sm">
            Globally restrict student access to Assignments, GitHub Submit, Submission History, and Doubt Desk while keeping existing data intact.
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
            <span>
              Last updated:{" "}
              <strong className="font-medium text-slate-200">{formattedUpdatedAt} IST</strong>
            </span>
            {config.updatedBy ? (
              <span>
                By: <strong className="font-medium text-slate-200">{config.updatedBy}</strong>
              </span>
            ) : null}
            <span>
              Config version:{" "}
              <strong className="font-mono text-cyan-300">v{config.configVersion}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void refreshConfig(false)}
            disabled={syncState === "syncing" || toggling}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/[0.08] disabled:opacity-60"
            title="Refresh Tasks Coming Soon Mode status"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncState === "syncing" ? "animate-spin text-amber-300" : ""}`}
            />
            <span>Sync</span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={isEnabled}
            aria-label="Toggle Tasks Coming Soon Mode"
            disabled={toggling}
            onClick={() => void handleToggle()}
            className={`group inline-flex items-center gap-3 rounded-2xl border px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-70 ${
              isEnabled
                ? "border-amber-400/45 bg-amber-400/15 text-amber-100 hover:bg-amber-400/20"
                : "border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1]"
            }`}
          >
            <span>{toggling ? "Saving..." : isEnabled ? "Coming Soon: ON" : "Coming Soon: OFF"}</span>
            <span
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                isEnabled ? "bg-amber-400" : "bg-slate-600"
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 transform items-center justify-center rounded-full bg-[#090a0f] shadow transition-transform ${
                  isEnabled ? "translate-x-5" : "translate-x-0.5"
                }`}
              >
                {toggling ? (
                  <Loader2 className="h-3 w-3 animate-spin text-amber-300" />
                ) : null}
              </span>
            </span>
          </button>
        </div>
      </div>

      {notice ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
          <span>{notice}</span>
        </div>
      ) : null}

      {error ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <span>{error}</span>
        </div>
      ) : null}
    </section>
  );
}
