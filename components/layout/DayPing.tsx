"use client";

import { useEffect } from "react";
import { kstDay, pingKey, shouldPing, STATS_TERMS } from "@/lib/dayPing";
import { useFeatures } from "@/lib/features";
import { useSession } from "@/lib/session";
import { rpc } from "@/lib/supabase/client";

const KEY = "moa:day";
let last: string | null = null; // 저장소를 못 쓰는 브라우저에서도 되풀이하지 않게
const read = () => {
  try {
    return localStorage.getItem(KEY) ?? last;
  } catch {
    return last;
  }
};

/** 이용 통계: 앱을 연 날과 모바일/PC 구분만 하루에 한 번. 수집이 켜졌고 새 처리방침에 동의한 회원만 */
export default function DayPing() {
  const { user, settings } = useSession();
  const on = useFeatures().on("stats") && (settings?.terms_version ?? 0) >= STATS_TERMS;
  const uid = user?.id;

  useEffect(() => {
    if (!uid || !on) return;
    let busy = false;
    const ping = async () => {
      const wide = window.matchMedia("(min-width: 768px)").matches;
      const now = new Date();
      if (busy || document.hidden || !shouldPing(read(), uid, now, wide)) return;
      busy = true;
      try {
        await rpc("track_day", { p_wide: wide });
        last = pingKey(uid, kstDay(now), wide);
        localStorage.setItem(KEY, last);
      } catch {
        // 조용히 두고 다음에 열거나 돌아올 때 다시
      }
      busy = false;
    };
    void ping();
    window.addEventListener("focus", ping);
    document.addEventListener("visibilitychange", ping);
    return () => {
      window.removeEventListener("focus", ping);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [uid, on]);

  return null;
}
