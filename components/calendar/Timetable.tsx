"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { hhmm, nowMin, rangeLabel, today } from "@/lib/time";

/** short: 모임방에서 비어 있지만 플레이 시간이 모자라 시작할 수 없는 칸 (빗금) */
export type BlockTone = "mine" | "meeting" | "avail" | "busy" | "friend" | "short";

export type TBlock = {
  key: string;
  start: number;
  end: number;
  tone: BlockTone;
  title?: string;
  sub?: string;
  /** 제목 앞 남색 배지 (카테고리 색으로 그린 확정 모임의 "모임") */
  badge?: string;
  /** 전날에서 이어진 조각 */
  continued?: boolean;
  /** 색을 바꿀 때 (일정 색). 없으면 tone 색 */
  className?: string;
  onClick?: () => void;
  /** 기간 일정의 첫날·마지막 날: 왼쪽 좁은 줄에 따로 (다른 일정을 가리지 않게) */
  side?: boolean;
};

type Props = {
  blocks: TBlock[];
  /** 루틴 배경 (옅은 하늘) */
  routine?: { start: number; end: number }[];
  dayOff?: boolean;
  /** 빈 칸을 누르면 그 시각(분) */
  onEmptyClick?: (min: number) => void;
  /** 0.5초 길게 누른 뒤 끌어 여러 칸 고르기 (홈) */
  selection?: { start: number; end: number } | null;
  onSelectionChange?: (sel: { start: number; end: number } | null) => void;
  /** 24:00 아래 흐리게 보이는 다음날 00:00~02:00 */
  nextDay?: { label: string; blocks: TBlock[] };
  emptyHint?: ReactNode;
  /** 처음 스크롤 위치를 다시 맞출 때 바꾸는 값 (날짜) */
  resetKey?: string;
  focusEvents?: boolean;
  readOnly?: boolean;
};

/** 왼쪽 좁은 줄 폭 (기간 일정) */
const SIDE = 84;
const ROW = 24; // 30분 한 칸 높이
const LEFT = 46;
// 제목 한 줄조차 보이지 않는 일정도 화면 밖으로 센다.
const MIN_VISIBLE = 18;
const hiddenAbove = (b: TBlock, top: number) => b.end / 30 * ROW <= top + MIN_VISIBLE;
const hiddenBelow = (b: TBlock, bottom: number) => b.start / 30 * ROW >= bottom - MIN_VISIBLE;

const TONE: Record<BlockTone, string> = {
  mine: "bg-fill text-ink shadow-[inset_3px_0_0_var(--color-gray-strong)]",
  busy: "bg-fill text-gray-text shadow-[inset_3px_0_0_var(--color-gray-strong)]",
  friend: "bg-fill text-gray-text",
  meeting: "bg-navy text-white",
  avail: "bg-navy text-white",
  short: "bg-hatch text-sub shadow-[inset_0_0_0_1px_var(--color-border)]",
};

/** 겹치는 블록을 나란히 놓기 */
function lanes(blocks: TBlock[]) {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: { b: TBlock; lane: number; of: number }[] = [];
  let cluster: { b: TBlock; lane: number }[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const of = Math.max(1, ...cluster.map((c) => c.lane + 1));
    for (const c of cluster) out.push({ ...c, of });
    cluster = [];
  };
  for (const b of sorted) {
    if (b.start >= clusterEnd) {
      flush();
      clusterEnd = -1;
    }
    const used = new Set(cluster.filter((c) => c.b.end > b.start).map((c) => c.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    cluster.push({ b, lane });
    clusterEnd = Math.max(clusterEnd, b.end);
  }
  flush();
  return out;
}

/**
 * C-01 30분 단위 시간표.
 * - PC 홈은 진행 중이거나 첫 번째 일정으로, 그 외에는 12:00 위치로. 위로 스크롤하면 00:00~12:00, 24:00 아래 다음날 00:00~02:00이 흐리게 보임
 * - 칸 위에서 끌면 스크롤. 빈 칸을 누르면 그 시각으로 입력창
 * - 홈은 0.5초 길게 누른 뒤 끌면 여러 칸 고르기
 */
export default function Timetable({ blocks, routine = [], dayOff, onEmptyClick, selection, onSelectionChange, nextDay, emptyHint, resetKey, readOnly, focusEvents = false }: Props) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [above, setAbove] = useState(0);
  const [below, setBelow] = useState(0);
  const previousKey = useRef<string | null>(null);
  const press = useRef<{ timer: ReturnType<typeof setTimeout> | null; x: number; y: number; anchor: number; active: boolean; moved: boolean }>({
    timer: null,
    x: 0,
    y: 0,
    anchor: 0,
    active: false,
    moved: false,
  });
  // 길게 눌러 고르는 중인지 (그리기에 쓰는 값이라 state로도 둠)
  const [selecting, setSelecting] = useState(false);

  // 날짜를 연 순간에만 위치를 맞춘다. 편집·실시간 갱신 중에는 사용자의 스크롤을 유지한다.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const scroller = grid?.closest<HTMLElement>("[data-scroll]");
    if (!scroller || !grid) return;
    const key = JSON.stringify([resetKey, focusEvents]);
    if (previousKey.current !== key) {
      previousKey.current = key;
      const now = nowMin();
      const active = resetKey === today() && blocks.find((b) => b.start <= now && now < b.end);
      const start = active ? active.start : Math.min(...blocks.map((b) => b.start));
      if (focusEvents && blocks.length) {
        const offset = grid.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
        scroller.scrollTop = offset + start / 30 * ROW - 40;
      } else {
        scroller.scrollTop = 24 * ROW - 8;
      }
    }
    if (!focusEvents) return;
    const update = () => {
      const top = scroller.getBoundingClientRect().top - grid.getBoundingClientRect().top;
      const bottom = top + scroller.clientHeight;
      setAbove(blocks.filter((b) => hiddenAbove(b, top)).length);
      setBelow(blocks.filter((b) => hiddenBelow(b, bottom)).length);
    };
    const observer = new ResizeObserver(update);
    observer.observe(scroller);
    scroller.addEventListener("scroll", update);
    update();
    return () => {
      scroller.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [blocks, focusEvents, resetKey]);

  const jump = (up: boolean) => {
    const grid = gridRef.current;
    const scroller = grid?.closest<HTMLElement>("[data-scroll]");
    if (!grid || !scroller) return;
    const top = scroller.getBoundingClientRect().top - grid.getBoundingClientRect().top;
    const hidden = blocks.filter((b) => up ? hiddenAbove(b, top) : hiddenBelow(b, top + scroller.clientHeight));
    const minutes = hidden.map((b) => b.start);
    const target = up ? Math.max(...minutes) : Math.min(...minutes);
    scroller.scrollTop = hidden.length ? scroller.scrollTop - top + target / 30 * ROW - 40 : 0;
  };

  const slotAt = (clientY: number) => {
    const r = gridRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(47, Math.floor((clientY - r.top) / ROW)));
  };

  const updateSel = (clientY: number) => {
    const s = slotAt(clientY);
    const a = press.current.anchor;
    onSelectionChange?.({ start: Math.min(a, s) * 30, end: (Math.max(a, s) + 1) * 30 });
  };

  useEffect(() => {
    // 길게 누른 뒤에는 화면이 스크롤되지 않게 막고 선택을 늘림
    const onTouchMove = (e: TouchEvent) => {
      if (!press.current.active) return;
      e.preventDefault();
      updateSel(e.touches[0].clientY);
    };
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => document.removeEventListener("touchmove", onTouchMove);
  });

  const selectable = !!onSelectionChange && !readOnly;

  const onPointerDown = (e: React.PointerEvent) => {
    if (readOnly || (e.target as HTMLElement).closest("[data-block]")) return;
    const p = press.current;
    p.x = e.clientX;
    p.y = e.clientY;
    p.moved = false;
    p.active = false;
    if (!selectable) return;
    const y = e.clientY;
    p.timer = setTimeout(() => {
      p.active = true;
      p.anchor = slotAt(y);
      navigator.vibrate?.(15);
      updateSel(y);
      setSelecting(true);
    }, 500);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (p.active) {
      if (e.pointerType === "mouse") updateSel(e.clientY);
      return;
    }
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) {
      p.moved = true;
      if (p.timer) clearTimeout(p.timer);
      p.timer = null;
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = press.current;
    if (p.timer) clearTimeout(p.timer);
    p.timer = null;
    if (p.active) {
      p.active = false;
      setSelecting(false);
      return;
    }
    if (!p.moved && !readOnly && onEmptyClick && !(e.target as HTMLElement).closest("[data-block]")) {
      if (selection) onSelectionChange?.(null);
      else onEmptyClick(slotAt(e.clientY) * 30);
    }
  };

  const sides = blocks.filter((b) => b.side);
  const hours = Array.from({ length: 25 }, (_, h) => h);
  const empty = blocks.length === 0 && !dayOff;

  return (
    <div className="relative select-none" style={{ paddingLeft: LEFT }}>
      {focusEvents && above > 0 && (
        <div className="sticky top-0 z-10 flex h-0 justify-end">
          <button type="button" className="h-8 rounded-full bg-navy px-3 text-caption font-bold text-white shadow-sm" onClick={() => jump(true)}>↑ 이전 일정 {above}개</button>
        </div>
      )}
      {/* 시각 글자 */}
      {hours.map((h) => (
        <div
          key={h}
          className={`absolute left-0 text-[11px] font-medium text-sub ${h === 0 && focusEvents ? "" : "-translate-y-1/2"}`}
          style={{ top: h * 2 * ROW }}
        >
          {h === 24 ? "24:00" : hhmm(h * 60)}
        </div>
      ))}
      <div
        ref={gridRef}
        role={onEmptyClick ? "grid" : undefined}
        aria-label="하루 시간표"
        className={`relative ${dayOff ? "bg-fill" : ""} ${selectable && selecting ? "touch-none" : ""}`}
        style={{ height: 48 * ROW }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          const p = press.current;
          if (p.timer) clearTimeout(p.timer);
          p.timer = null;
        }}
        onContextMenu={(e) => selectable && e.preventDefault()}
      >
        {/* 칸 선 */}
        {Array.from({ length: 48 }, (_, i) => (
          <div key={i} className={`absolute inset-x-0 border-t ${i % 2 ? "border-dashed border-line/70" : "border-line"}`} style={{ top: i * ROW }} />
        ))}
        {/* 루틴 배경 */}
        {!dayOff &&
          routine.map((r, i) => <div key={i} aria-hidden className="absolute inset-x-0 bg-routine" style={{ top: (r.start / 30) * ROW, height: ((r.end - r.start) / 30) * ROW }} />)}
        {dayOff && (
          <div className="pointer-events-none absolute inset-x-0 top-[calc(50%-14px)] flex justify-center" style={{ top: 12 * 2 * ROW - 80 }}>
            <span className="rounded-full bg-surface px-3 py-1 text-caption font-bold text-gray-text shadow-[0_0_0_1px_var(--color-line)]">하루 종일 불가능</span>
          </div>
        )}
        {empty && emptyHint && (
          <div className="pointer-events-none absolute inset-x-0 flex justify-center" style={{ top: 13 * 2 * ROW }}>
            <span className="rounded-full bg-surface px-3 py-1 text-caption font-medium text-sub">{emptyHint}</span>
          </div>
        )}
        {/* 블록 */}
        {[...lanes(sides).map((x) => ({ ...x, base: 0, width: `${SIDE}px` })), ...lanes(blocks.filter((b) => !b.side)).map((x) => ({ ...x, base: sides.length ? SIDE : 0, width: sides.length ? `(100% - ${SIDE}px)` : "100%" }))].map(({ b, lane, of, base, width }) => {
          const h = ((b.end - b.start) / 30) * ROW;
          return (
            <button
              key={b.key}
              type="button"
              data-block
              disabled={!b.onClick}
              onClick={b.onClick}
              className={`absolute flex flex-col overflow-hidden rounded-sm px-2 py-1 text-left disabled:cursor-default ${b.className ?? TONE[b.tone]}`}
              style={{ top: (b.start / 30) * ROW + 1, height: h - 2, left: `calc(${base + 2}px + ${width} * ${lane / of})`, width: `calc(${width} / ${of} - 4px)` }}
            >
              {b.tone === "short" ? (
                <span className="max-w-full self-start truncate rounded-full bg-surface px-2 py-0.5 text-[12px] font-bold leading-tight text-gray-text shadow-[0_0_0_1px_var(--color-border)]">{b.title}</span>
              ) : (
                <span className={`${b.side ? "line-clamp-2" : "truncate"} text-[13px] font-bold leading-tight`}>{b.badge && <span className="mr-1 rounded-xs bg-navy px-1 text-[10px] text-white">{b.badge}</span>}{b.title}</span>
              )}
              {h > 34 && b.tone !== "short" && <span className={`${b.side ? "" : "truncate"} text-[11px] ${b.tone === "meeting" || b.tone === "avail" ? "text-white/80" : "text-sub"}`}>{b.sub ?? rangeLabel(b.start, b.end)}</span>}
            </button>
          );
        })}
        {/* 길게 눌러 고른 칸 */}
        {selection && (
          <div
            className="pointer-events-none absolute inset-x-0 rounded-sm bg-navy/10 shadow-[inset_0_0_0_2px_var(--color-navy)]"
            style={{ top: (selection.start / 30) * ROW, height: ((selection.end - selection.start) / 30) * ROW }}
          >
            <span className="absolute -bottom-2 right-2 size-4 rounded-full border-2 border-surface bg-navy" />
          </div>
        )}
      </div>
      {/* 다음날 00:00~02:00 미리보기 */}
      {nextDay && (
        <div className="relative opacity-45" aria-label={`${nextDay.label} 미리보기`}>
          <div className="absolute -top-0.5 right-0 rounded-full bg-fill px-2 py-0.5 text-[11px] font-bold text-gray-text">{nextDay.label}</div>
          {[1, 2].map((h) => (
            <div key={h} className="absolute -translate-y-1/2 text-[11px] font-medium text-sub" style={{ top: h * 2 * ROW, left: -LEFT }}>
              {hhmm(h * 60)}
            </div>
          ))}
          <div className="relative" style={{ height: 4 * ROW }}>
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="absolute inset-x-0 border-t border-line" style={{ top: i * ROW }} />
            ))}
            {nextDay.blocks
              .filter((b) => b.start < 120)
              .map((b) => (
                <div key={b.key} className={`absolute inset-x-0.5 rounded-sm px-2 py-1 text-[12px] font-bold ${b.className ?? TONE[b.tone]}`} style={{ top: (b.start / 30) * ROW + 1, height: ((Math.min(b.end, 120) - b.start) / 30) * ROW - 2 }}>
                  {b.title}
                </div>
              ))}
          </div>
        </div>
      )}
      {focusEvents && below > 0 && (
        <div className="sticky bottom-0 z-10 flex h-0 justify-end">
          <button type="button" className="h-8 -translate-y-full rounded-full bg-navy px-3 text-caption font-bold text-white shadow-sm" onClick={() => jump(false)}>↓ 다음 일정 {below}개</button>
        </div>
      )}
    </div>
  );
}

