"use client";

import { useSyncExternalStore } from "react";

/** PC 화면 기준 (Tailwind md, 768px 이상 = 태블릿 포함 PC) */
export const PC_QUERY = "(min-width: 768px)";

/** 미디어 쿼리 결과. 서버에서는 false(모바일 먼저)로 그리고 브라우저에서 실제 값으로 바뀝니다. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
