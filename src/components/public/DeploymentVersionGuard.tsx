"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export const GATEWAY_BROADCAST_CHANNEL = "perfionix-payment-gateway";
export const BEFORE_VERSION_RELOAD_EVENT = "perfionix:before-version-reload";

const CLIENT_APP_VERSION =
  process.env.NEXT_PUBLIC_APP_VERSION?.trim() || "dev";
const RELOADED_VERSION_KEY = "perfionix_reloaded_version";
const CHUNK_RELOAD_AT_KEY = "perfionix_chunk_reload_at";

declare global {
  interface Window {
    __perfionixCheckoutInProgress?: boolean;
  }
}

async function purgeStaleBrowserCachesAndSw(): Promise<void> {
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
  } catch {
    // ignore serviceWorker errors
  }

  try {
    if ("caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
    }
  } catch {
    // ignore cacheStorage errors
  }

  try {
    // Remove any legacy localStorage gateway overrides if a previous build set any
    const legacyKeys = [
      "payment_gateway",
      "activePaymentGateway",
      "perfionix_payment_gateway",
      "enable_cashfree_payment",
    ];
    for (const k of legacyKeys) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore storage access issues
  }
}

function isSafeToReload(pathname: string | null): boolean {
  if (typeof window === "undefined") return false;
  if (window.__perfionixCheckoutInProgress) return false;
  if (pathname?.startsWith("/payment/")) return false;
  return true;
}

export function DeploymentVersionGuard() {
  const pathname = usePathname();
  const reloadingRef = useRef(false);

  const performSafeReload = useCallback(
    async (reason: "version" | "chunk", serverVersion?: string) => {
      if (reloadingRef.current || !isSafeToReload(pathname)) return;

      try {
        if (reason === "version" && serverVersion) {
          const alreadyReloadedFor =
            window.sessionStorage.getItem(RELOADED_VERSION_KEY);
          if (alreadyReloadedFor === serverVersion) {
            return;
          }
          window.sessionStorage.setItem(RELOADED_VERSION_KEY, serverVersion);
        }

        if (reason === "chunk") {
          const lastChunkReload = Number(
            window.sessionStorage.getItem(CHUNK_RELOAD_AT_KEY) || "0"
          );
          if (Date.now() - lastChunkReload < 30_000) {
            return;
          }
          window.sessionStorage.setItem(
            CHUNK_RELOAD_AT_KEY,
            String(Date.now())
          );
        }
      } catch {
        // continue if sessionStorage unavailable
      }

      reloadingRef.current = true;
      try {
        window.dispatchEvent(new CustomEvent(BEFORE_VERSION_RELOAD_EVENT));
      } catch {
        // ignore event dispatch errors
      }
      await purgeStaleBrowserCachesAndSw();
      window.location.reload();
    },
    [pathname]
  );

  const checkVersion = useCallback(async () => {
    if (reloadingRef.current || CLIENT_APP_VERSION === "dev") return;
    try {
      const res = await fetch("/api/version", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      if (!res.ok) return;
      const body = (await res.json()) as { version?: string };
      const serverVersion = body?.version?.trim();
      if (
        serverVersion &&
        serverVersion !== "dev" &&
        serverVersion !== CLIENT_APP_VERSION
      ) {
        await performSafeReload("version", serverVersion);
      }
    } catch {
      // keep running gracefully on transient offline state
    }
  }, [performSafeReload]);

  useEffect(() => {
    void purgeStaleBrowserCachesAndSw();
    void checkVersion();

    const interval = window.setInterval(() => {
      void checkVersion();
    }, 30_000);

    const onFocus = () => void checkVersion();
    const onOnline = () => void checkVersion();
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkVersion();
      }
    };

    const onError = (event: ErrorEvent) => {
      const msg = String(event?.message || "");
      const targetSrc = (event?.target as HTMLScriptElement | null)?.src || "";
      if (
        msg.includes("ChunkLoadError") ||
        msg.includes("Loading chunk") ||
        targetSrc.includes("/_next/static/chunks/")
      ) {
        void performSafeReload("chunk");
      }
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reasonStr = String(
        (event?.reason as { message?: string; name?: string })?.message ||
          event?.reason ||
          ""
      );
      if (
        reasonStr.includes("ChunkLoadError") ||
        reasonStr.includes("Loading chunk") ||
        reasonStr.includes("Failed to fetch dynamically imported module")
      ) {
        void performSafeReload("chunk");
      }
    };

    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("error", onError, true);
    window.addEventListener("unhandledrejection", onUnhandledRejection);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("error", onError, true);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, [checkVersion, performSafeReload]);

  return null;
}
