"use client";

import { useEffect, useRef } from "react";

/**
 * Periodically triggers `callback` while the tab is visible and also refreshes
 * immediately when the window regains focus or becomes visible.
 */
export function useAutoRefresh(
  callback: () => void | Promise<void>,
  intervalMs = 5000,
  enabled = true
) {
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return;

    const trigger = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      void callbackRef.current();
    };

    const intervalId = window.setInterval(trigger, intervalMs);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void callbackRef.current();
      }
    };

    const onFocus = () => {
      trigger();
    };

    const onOnline = () => {
      trigger();
    };

    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs, enabled]);
}
