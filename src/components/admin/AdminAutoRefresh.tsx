"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";

export function AdminAutoRefresh({ intervalMs = 6000 }: { intervalMs?: number }) {
  const router = useRouter();

  const refreshServerPage = useCallback(() => {
    router.refresh();
  }, [router]);

  useAutoRefresh(refreshServerPage, intervalMs, true);

  return null;
}
