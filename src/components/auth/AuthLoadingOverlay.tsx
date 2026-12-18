"use client";

import { Loader2 } from "lucide-react";

interface AuthLoadingOverlayProps {
  visible: boolean;
  label?: string;
}

/**
 * Transparent frosted-glass overlay shown during credential submission.
 * Uses pure backdrop-filter blur without white background tint so the
 * underlying sign-in UI remains visible and never looks washed out.
 */
export function AuthLoadingOverlay({
  visible,
  label = "Signing in...",
}: AuthLoadingOverlayProps) {
  return (
    <div
      aria-hidden={!visible}
      aria-live={visible ? "polite" : "off"}
      className={`fixed inset-0 z-50 flex items-center justify-center px-4 transition-opacity duration-200 ${
        visible
          ? "pointer-events-auto opacity-100"
          : "pointer-events-none opacity-0"
      }`}
      style={{
        backgroundColor: "transparent",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
      }}
    >
      <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-[#0e1118]/80 px-5 py-3.5 text-sm font-semibold text-white shadow-2xl">
        <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
        <span>{label}</span>
      </div>
    </div>
  );
}
