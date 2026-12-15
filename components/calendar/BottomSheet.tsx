"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export type SheetSnap = "collapsed" | "middle" | "full";

type Props = {
  children: ReactNode;
  /** 손잡이 바로 아래, 늘 보이는 머리(날짜 제목 + 버튼) */
  header?: ReactNode;
  /** 시트 맨 아래 고정 (여러 칸 고를 때 [취소][일정 추가] 등) */
  footer?: ReactNode;
  snap?: SheetSnap;
  onSnapChange?: (snap: SheetSnap) => void;
  /** 접힘 높이(px). 시간표가 2~3줄 보이게. 작은 폰(높이 740 미만)은 150 */
  collapsedHeight?: number;
  /** 화면 아래에서 띄울 높이 (하단 탭 64, 모임방은 주 버튼 자리) */
  bottom?: number;
  /** 전체로 펼쳤을 때 하단 탭을 가림 */
  coverTab?: boolean;
};

const HEADER = 56;

/**
 * C-01 모바일 바텀시트.
 * - 높이 3단: 접힘 / 중간 / 전체. 전체일 때 하단 탭을 가림(body[data-sheet=full])
 * - 끌기는 위쪽 손잡이로만. 시트 안(시간표 칸) 위에서 끌면 안쪽이 스크롤됨
 * - PC(md 이상)에서는 쓰지 않고 캘린더 옆에 나란히 둠 (CalendarLayout)
 */
export default function BottomSheet({ children, header, footer, snap: snapProp, onSnapChange, collapsedHeight, bottom = 64, coverTab = true }: Props) {
  const [inner, setInner] = useState<SheetSnap>("collapsed");
  const snap = snapProp ?? inner;
  const [vh, setVh] = useState(844);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; h: number; moved: boolean } | null>(null);

  useEffect(() => {
    const update = () => setVh(window.innerHeight);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  useEffect(() => {
    if (snap === "full" && coverTab) document.body.dataset.sheet = "full";
    else delete document.body.dataset.sheet;
    return () => {
      delete document.body.dataset.sheet;
    };
  }, [snap, coverTab]);

  const small = vh < 740;
  const fullBottom = coverTab ? 0 : bottom;
  const heights: Record<SheetSnap, number> = {
    collapsed: collapsedHeight ?? (small ? 150 : 176),
    middle: Math.round((vh - bottom) * 0.58),
    full: vh - HEADER - fullBottom,
  };
  const setSnap = (s: SheetSnap) => {
    setInner(s);
    onSnapChange?.(s);
  };

  const height = drag ?? heights[snap];
  const off = snap === "full" && drag === null ? fullBottom : bottom;

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    start.current = { y: e.clientY, h: heights[snap], moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const dy = start.current.y - e.clientY;
    if (Math.abs(dy) > 4) start.current.moved = true;
    if (!start.current.moved) return;
    setDrag(Math.max(heights.collapsed, Math.min(heights.full, start.current.h + dy)));
  };
  const onPointerUp = () => {
    const s = start.current;
    start.current = null;
    if (drag !== null) {
      const nearest = (Object.keys(heights) as SheetSnap[]).reduce((a, b) => (Math.abs(heights[a] - drag) <= Math.abs(heights[b] - drag) ? a : b));
      setSnap(nearest);
      setDrag(null);
    } else if (s && !s.moved) {
      // 손잡이를 누르면 다음 높이로
      setSnap(snap === "collapsed" ? "middle" : snap === "middle" ? "full" : "collapsed");
    }
  };

  return (
    <section
      aria-label="시간표 시트"
      className={`fixed inset-x-0 z-30 flex flex-col rounded-t-sheet bg-surface shadow-[0_-8px_28px_rgba(31,42,68,0.12)] md:hidden ${drag === null ? "transition-[height,bottom] duration-200" : ""}`}
      style={{ height, bottom: `calc(${off}px + ${off ? "env(safe-area-inset-bottom)" : "0px"})` }}
    >
      <button
        type="button"
        aria-label={`시트 높이 바꾸기, 지금 ${snap === "collapsed" ? "접힘" : snap === "middle" ? "중간" : "전체"}`}
        className="flex h-[26px] w-full shrink-0 cursor-grab touch-none items-center justify-center"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <span className="h-[5px] w-11 rounded-full bg-border" />
      </button>
      {header && <div className="shrink-0 px-[18px] pb-3">{header}</div>}
      <div data-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[18px] pb-4">
        {children}
      </div>
      {footer && <div className="shrink-0 border-t border-line px-[18px] pb-[calc(12px+env(safe-area-inset-bottom))] pt-3">{footer}</div>}
    </section>
  );
}
