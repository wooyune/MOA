"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Page = "room" | "cal" | "edit" | "set";
const at = () => (history.state as { moaRoom?: Page } | null)?.moaRoom ?? "room";

/**
 * 모임방 안의 화면(상세 · 달력 · 내 응답 수정 · 설정). history에 한 칸 쌓아 휴대폰 뒤로 가기로 돌아옴.
 * guard가 true를 돌려주면(저장 안 한 변경이 있으면) 뒤로 가기를 멈춤.
 */
export function usePage() {
  const [page, setPage] = useState<Page>("room");
  const guard = useRef<(() => boolean) | null>(null);
  const now = useRef<Page>("room");
  /** 저장·버리기로 닫는 중이면 묻지 않음 */
  const leaving = useRef(false);
  const show = (p: Page) => {
    now.current = p;
    leaving.current = false;
    setPage(p);
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    // 새로고침하면 상세부터 보이므로 남은 표시를 지움
    if (at() !== "room") history.replaceState({ ...history.state, moaRoom: "room" }, "");
    const onPop = () => {
      const p = at();
      if (p === now.current) return;
      if (!leaving.current && guard.current?.()) {
        history.pushState({ moaRoom: now.current }, "");
        return;
      }
      show(p);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback((p: Page) => {
    if (p === now.current) return;
    history.pushState({ moaRoom: p }, "");
    show(p);
  }, []);
  /** 한 칸 앞 화면으로. guard를 묻지 않으니 저장하거나 버린 뒤에 부름 */
  const back = useCallback(() => {
    leaving.current = true;
    if (at() === now.current && now.current !== "room") history.back();
    else show("room");
  }, []);
  const setGuard = useCallback((fn: (() => boolean) | null) => {
    guard.current = fn;
  }, []);
  return { page, go, back, setGuard };
}
export type PageNav = ReturnType<typeof usePage>;
