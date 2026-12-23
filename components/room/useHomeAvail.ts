"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { HomeAvail } from "@/lib/avail";
import { fetchAvail } from "@/lib/availApi";
import { useSession } from "@/lib/session";

/** 내 홈의 모임 가능일. 게스트는 쓰지 않음(on=false) */
export function useHomeAvail(on: boolean) {
  const { settings } = useSession();
  const [saved, setSaved] = useState<Pick<HomeAvail, "days" | "offs"> | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    () =>
      fetchAvail().then(
        (v) => {
          setSaved(v);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [],
  );
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(load, 0);
    window.addEventListener("focus", load);
    return () => {
      clearTimeout(t);
      window.removeEventListener("focus", load);
    };
  }, [on, load]);
  const home = useMemo<HomeAvail | null>(
    () => (saved && settings ? { ...saved, routine: { online: settings.routine, offline: settings.routine_offline }, applyEvents: settings.apply_events } : null),
    [saved, settings],
  );
  return { home, failed, reload: load };
}
