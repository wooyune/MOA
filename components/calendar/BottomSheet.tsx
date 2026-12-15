"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export type SheetSnap = "collapsed" | "middle" | "full";

type Props = {
  children: ReactNode;
  /** 손잡이 바로 아래, 늘 보이는 머리(날짜 제목 + 버튼) */
  header?: ReactNode;
  snap?: SheetSnap;
  onSnapChange?: (snap: SheetSnap) => void;
  /** 접힘 높이(px). 시간표가 2~3줄 보이게. 작은 폰(높이 740 미만)은 150 */
  collapsedHeight?: number;
  /** 하단 탭이 있는 화면인지. 모임방 상세(R-03~R-05)처럼 탭을 숨긴 화면은 false */
  tabBar?: boolean;
  /** 시트 맨 아래 고정 자리 (모임방 상세의 주 버튼 등) */
  footer?: ReactNode;
};

const HEADER = 56; // 헤더 높이
const TAB = 64; // 하단 탭 높이

/**
 * C-01 모바일 바텀시트.
 * - 높이 3단: 접힘 / 중간 / 전체. 전체일 때 하단 탭을 가림(body[data-sheet=full])
 * - 끌기는 위쪽 손잡이로만. 시트 안(시간표 칸) 위에서 끌면 안쪽이 스크롤됨
 * - PC(md 이상)에서는 쓰지 않고 캘린더 옆에 나란히 둠 (CalendarLayout)
 */
export default function BottomSheet({ children, header, snap: snapProp, onSnapChange, collapsedHeight, tabBar = true, footer }: Props) {
  const [inner, setInner] = useState<SheetSnap>("collapsed");
  const snap = snapProp ?? inner;
  const [vh, setVh] = useState(844);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; h: number } | null>(null);

  useEffect(() => {
    const update = () => setVh(window.innerHeight);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  useEffect(() => {
    if (snap === "full" && tabBar) document.body.dataset.sheet = "full";
    else delete document.body.dataset.sheet;
    return () => {
      delete document.body.dataset.sheet;
    };
  }, [snap, tabBar]);

  const small = vh < 740;
  const tab = tabBar ? TAB : 0;
  const heights: Record<SheetSnap, number> = {
    collapsed: collapsedHeight ?? (small ? 150 : 176),
    middle: Math.round((vh - tab) * 0.56),
    full: vh - HEADER,
  };
  const setSnap = (s: SheetSnap) => {
    setInner(s);
    onSnapChange?.(s);
  };

  const height = drag ?? heights[snap];
  const bottom = snap === "full" && drag === null ? 0 : tab;

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    start.current = { y: e.clientY, h: heights[snap] };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const next = start.current.h + (start.current.y - e.clientY);
    setDrag(Math.max(heights.collapsed, Math.min(heights.full, next)));
  };
  const onPointerUp = () => {
    if (drag !== null) {
      // 가장 가까운 단으로 붙음
      const nearest = (Object.keys(heights) as SheetSnap[]).reduce((a, b) =>
        Math.abs(heights[a] - drag) <= Math.abs(heights[b] - drag) ? a : b,
      );
      setSnap(nearest);
    }
    start.current = null;
    setDrag(null);
  };
  const cycle = () => setSnap(snap === "collapsed" ? "middle" : snap === "middle" ? "full" : "collapsed");

  return (
    <section
      aria-label="시간표 시트"
      className={`fixed inset-x-0 z-30 flex flex-col rounded-t-sheet bg-surface shadow-[0_-8px_28px_rgba(31,42,68,0.12)] md:hidden ${
        drag === null ? "transition-[height,bottom] duration-200" : ""
      }`}
      style={{ height, bottom }}
    >
      <button
        type="button"
        aria-label={`시트 높이 바꾸기, 지금 ${snap === "collapsed" ? "접힘" : snap === "middle" ? "중간" : "전체"}`}
        className="flex h-[26px] w-full shrink-0 cursor-grab touch-none items-center justify-center"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={() => drag === null && start.current === null && cycle()}
      >
        <span className="h-[5px] w-11 rounded-full bg-border" />
      </button>
      {header && <div className="shrink-0 px-[18px] pb-3">{header}</div>}
      {/* 안쪽은 Timetable처럼 스스로 스크롤하는 것을 넣어도 되고, 길면 이 칸이 스크롤됨 */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-[18px] pb-4">{children}</div>
      {footer && <div className={`shrink-0 border-t border-line px-4 pt-3 ${tabBar ? "pb-3" : "pb-[calc(12px+env(safe-area-inset-bottom))]"}`}>{footer}</div>}
    </section>
  );
}
