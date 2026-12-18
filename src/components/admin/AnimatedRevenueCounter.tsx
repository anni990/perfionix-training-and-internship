"use client";

import { useEffect, useRef, useState } from "react";

const ANIMATION_DURATION_MS = 1800;

const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

interface AnimatedRevenueCounterProps {
  value: number;
  ready?: boolean;
}

/**
 * Smoothly animates an INR currency figure using requestAnimationFrame
 * with cubic ease-out deceleration and tabular-nums alignment.
 */
export function AnimatedRevenueCounter({
  value,
  ready = true,
}: AnimatedRevenueCounterProps) {
  const safeTarget = Number.isFinite(value) ? Math.max(0, value) : 0;

  const [displayValue, setDisplayValue] = useState<number>(0);
  const displayedRef = useRef<number>(0);
  const lastTargetRef = useRef<number | null>(null);
  const hasAnimatedInitialRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!ready) return;

    if (
      hasAnimatedInitialRef.current &&
      lastTargetRef.current === safeTarget &&
      displayedRef.current === safeTarget
    ) {
      return;
    }

    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const fromValue = hasAnimatedInitialRef.current
      ? displayedRef.current
      : 0;

    hasAnimatedInitialRef.current = true;
    lastTargetRef.current = safeTarget;

    if (prefersReducedMotion || fromValue === safeTarget) {
      displayedRef.current = safeTarget;
      setDisplayValue(safeTarget);
      return;
    }

    let startTime: number | null = null;

    const tick = (timestamp: number) => {
      if (startTime === null) {
        startTime = timestamp;
      }

      const elapsed = timestamp - startTime;
      const progress = Math.min(elapsed / ANIMATION_DURATION_MS, 1);
      const easedProgress = 1 - Math.pow(1 - progress, 3);
      const nextValue = fromValue + (safeTarget - fromValue) * easedProgress;

      displayedRef.current = nextValue;
      setDisplayValue(nextValue);

      if (progress < 1) {
        rafIdRef.current = requestAnimationFrame(tick);
      } else {
        displayedRef.current = safeTarget;
        setDisplayValue(safeTarget);
        rafIdRef.current = null;
      }
    };

    rafIdRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [safeTarget, ready]);

  return (
    <span style={{ fontVariantNumeric: "tabular-nums" }}>
      {INR_FORMATTER.format(displayValue)}
    </span>
  );
}
