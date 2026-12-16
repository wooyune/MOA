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
 * - 끌기는 위쪽 손잡이와 머리(날짜 줄)로. 시트 안(시간표 칸) 위에서 끌면 안쪽이 스크롤됨
 * - 휙 밀면 그 방향 다음 높이로, 끝을 넘기면 고무줄처럼 조금만 따라옴
 * - PC(md 이상)에서는 쓰지 않고 캘린더 옆에 나란히 둠 (CalendarLayout)
 */
const STICK = 36;
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

export default function BottomSheet({ children, header, footer, snap: snapProp, onSnapChange, collapsedHeight, bottom = 64, coverTab = true }: Props) {
  const [inner, setInner] = useState<SheetSnap>("collapsed");
  const snap = snapProp ?? inner;
  const [vh, setVh] = useState(844);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; h: number; moved: boolean; id: number; last: { y: number; t: number }[] } | null>(null);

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
  const order: SheetSnap[] = ["collapsed", "middle", "full"];
  const setSnap = (s: SheetSnap) => {
    setInner(s);
    onSnapChange?.(s);
  };

  // 시트는 늘 전체 높이로 두고 아래로 밀어 내려서(transform) 보이는 높이를 바꿔요.
  // 높이를 바꾸면 안쪽 시간표가 매 프레임 다시 배치돼 뚝뚝 끊겨 보여서예요.
  const h = drag ?? heights[snap];
  const off = snap === "full" && drag === null ? fullBottom : bottom;
  const shift = vh - HEADER - off - h; // 시트를 아래로 미는 만큼 (안전 영역 빼고)
  const safe = off ? " - env(safe-area-inset-bottom)" : "";
  const anim = drag === null ? { transition: `transform 380ms ${EASE}` } : undefined;

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    start.current = { y: e.clientY, h: heights[snap], moved: false, id: e.pointerId, last: [{ y: e.clientY, t: e.timeStamp }] };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const st = start.current;
    if (!st || st.id !== e.pointerId) return;
    const dy = st.y - e.clientY;
    if (!st.moved) {
      if (Math.abs(dy) < 6) return;
      st.moved = true;
      // 움직이기 시작한 뒤에만 잡아요. 머리의 버튼은 그냥 누르면 눌려요
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    st.last = [...st.last.slice(-4), { y: e.clientY, t: e.timeStamp }];
    // 중간 높이에서 한 번 걸려요: 근처(±STICK)에서는 손가락보다 덜 움직이고, 손을 떼지 않고 더 끌면 넘어가요
    const m = heights.middle;
    const stick = (x: number) => (Math.abs(x - m) < STICK ? m + (x - m) * 0.25 : x + (x > m ? -STICK * 0.75 : STICK * 0.75));
    let next = st.h + stick(st.h + dy) - stick(st.h);
    // 끝을 넘으면 고무줄처럼 조금만 따라와요
    if (next > heights.full) next = heights.full + (next - heights.full) * 0.2;
    if (next < heights.collapsed) next = heights.collapsed - (heights.collapsed - next) * 0.2;
    setDrag(next);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const st = start.current;
    start.current = null;
    if (!st || st.id !== e.pointerId) return;
    if (st.moved && drag !== null) {
      const a = st.last[0];
      const b = st.last[st.last.length - 1];
      const v = b.t > a.t ? (a.y - b.y) / (b.t - a.t) : 0; // 위로 +, px/ms
      const cur = Math.max(heights.collapsed, Math.min(heights.full, drag));
      let target: SheetSnap;
      if (Math.abs(v) > 0.45) {
        // 휙 밀면 그 방향의 다음 높이로
        const up = v > 0;
        target = (up ? order.find((s) => heights[s] > cur + 8) : [...order].reverse().find((s) => heights[s] < cur - 8)) ?? (up ? "full" : "collapsed");
      } else {
        target = order.reduce((x, y) => (Math.abs(heights[x] - cur) <= Math.abs(heights[y] - cur) ? x : y));
      }
      setSnap(target);
      setDrag(null);
    } else if (e.currentTarget.hasAttribute("data-handle")) {
      // 손잡이를 누르면 다음 높이로
      setSnap(snap === "collapsed" ? "middle" : snap === "middle" ? "full" : "collapsed");
    }
  };
  const dragProps = { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp };

  return (
    <section
      aria-label="시간표 시트"
      className="fixed inset-x-0 z-30 flex flex-col rounded-t-sheet bg-surface shadow-[0_-8px_28px_rgba(31,42,68,0.12)] will-change-transform md:hidden"
      style={{ top: HEADER, height: vh - HEADER, transform: `translateY(calc(${shift}px${safe}))`, ...anim }}
    >
      <button
        type="button"
        data-handle
        aria-label={`시트 높이 바꾸기, 지금 ${snap === "collapsed" ? "접힘" : snap === "middle" ? "중간" : "전체"}`}
        className="flex h-[26px] w-full shrink-0 cursor-grab touch-none items-center justify-center"
        {...dragProps}
      >
        <span className="h-[5px] w-11 rounded-full bg-border" />
      </button>
      {header && (
        <div className="shrink-0 touch-none px-[18px] pb-3" {...dragProps}>
          {header}
        </div>
      )}
      <div data-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[18px]" style={{ paddingBottom: (drag === null ? Math.max(0, shift + off) : 0) + 16 }}>
        {children}
      </div>
      {footer && (
        <div className="shrink-0 border-t border-line bg-surface px-[18px] pb-[calc(12px+env(safe-area-inset-bottom))] pt-3" style={{ transform: `translateY(${-(shift + off)}px)`, ...anim }}>
          {footer}
        </div>
      )}
    </section>
  );
}
