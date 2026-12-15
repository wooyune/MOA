"use client";

import { useSyncExternalStore } from "react";

/** PC 화면(768px 이상, 태블릿 포함)인지. 서버에서는 모바일로 봅니다. */
export function useIsPC() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(min-width: 768px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 768px)").matches,
    () => false,
  );
}

/** 작은 폰(높이 740 미만) */
export function useIsShort() {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("resize", cb);
      return () => window.removeEventListener("resize", cb);
    },
    () => window.innerHeight < 740,
    () => false,
  );
}
