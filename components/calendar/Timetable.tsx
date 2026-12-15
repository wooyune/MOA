"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import {
  DAY_MINUTES,
  SLOT_MINUTES,
  addDays,
  formatDay,
  formatMinute,
  formatRange,
  segmentsForDay,
  type DateKey,
  type DaySegment,
  type TimedEvent,
} from "@/lib/time";

export type TimetableEvent = TimedEvent & {
  title: string;
  /**
   * mine = 내 일정(회색, 모임방에서는 "불가능") / meeting = 확정된 모임(네이비)
   * available = 모임방 가능한 시간(네이비)
   */
  kind: "mine" | "meeting" | "available";
  /** 블록 오른쪽 위 작은 글자 (모임방의 "수정", "수정 · 삭제") */
  note?: string;
};

type Props = {
  day: DateKey;
  events: TimetableEvent[];
  /** 루틴 시간 (그날 기준 분). 옅은 배경일 뿐이라 누르면 빈칸처럼 동작 */
  routine?: { start: number; end: number }[];
  /** 하루 종일 불가능: 시간표 전체 회색 + 안내 */
  allDayOff?: boolean;
  /** 빈칸 누르기. 30분 단위 시각(분)을 넘김 */
  onSlotPress?: (day: DateKey, minute: number) => void;
  onEventPress?: (event: TimetableEvent) => void;
  /** 24:00 아래 다음날 00:00~02:00을 지나 더 내렸을 때 */
  onNextDay?: () => void;
  /** 일정이 하나도 없을 때 안내. null이면 숨김 */
  emptyHint?: string | null;
  /** 친구 시간표처럼 읽기만 */
  readOnly?: boolean;
  /** 처음 보여줄 시각 (기본 12:00) */
  initialMinute?: number;
  className?: string;
};

const PX_PER_MIN = 1; // 30분 = 30px
const LABEL_W = 44;
const NEXT_DAY_PREVIEW = 120; // 다음날 00:00~02:00
const SLOTS = DAY_MINUTES / SLOT_MINUTES;

/**
 * C-01 30분 단위 시간표 (홈 H-01, 모임방 R-03, 친구 시간표 F-01 공통).
 * - 처음 열면 12:00 위치. 위로 올리면 00:00~, 24:00 아래 다음날 00:00~02:00이 흐리게 보이고 더 내리면 onNextDay
 * - 칸 위에서 끌면 스크롤(칠하기 없음). 빈칸을 누르면 onSlotPress
 * - 자정을 넘는 일정은 날짜별로 나눠 그림(lib/time segmentsForDay)
 */
export default function Timetable({
  day,
  events,
  routine = [],
  allDayOff = false,
  onSlotPress,
  onEventPress,
  onNextDay,
  emptyHint = "빈칸을 눌러 일정을 추가해보세요.",
  readOnly = false,
  initialMinute = 12 * 60,
  className = "",
}: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const viaNextDay = useRef(false);

  const segments = segmentsForDay(events, day);
  const nextDay = addDays(day, 1);
  const preview = segmentsForDay(events, nextDay).filter((s) => s.start < NEXT_DAY_PREVIEW);

  // 날짜가 바뀌면 12:00으로, 아래로 내려서 다음날로 넘어왔으면 00:00으로
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    // 시각 글자가 줄 위로 살짝 올라가 있어서 조금 위에서 멈춤
    el.scrollTop = viaNextDay.current ? 0 : Math.max(0, initialMinute * PX_PER_MIN - 10);
    viaNextDay.current = false;
  }, [day, initialMinute]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !onNextDay) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && (scroller.current?.scrollTop ?? 0) > 0) {
          viaNextDay.current = true;
          onNextDay();
        }
      },
      { root: scroller.current, threshold: 1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [onNextDay]);

  const isEmpty = segments.length === 0 && !allDayOff;

  return (
    <div ref={scroller} className={`relative min-h-0 flex-1 overflow-y-auto overscroll-contain ${className}`}>
      <div className="relative" style={{ height: DAY_MINUTES * PX_PER_MIN }}>
        <Grid />
        <div className="absolute inset-y-0 right-0" style={{ left: LABEL_W }}>
          {routine.map((r, i) => (
            <div
              key={i}
              aria-hidden
              className="absolute inset-x-0 bg-routine"
              style={{ top: r.start * PX_PER_MIN, height: (r.end - r.start) * PX_PER_MIN }}
            />
          ))}
          {!readOnly &&
            !allDayOff &&
            Array.from({ length: SLOTS }, (_, i) => {
              const m = i * SLOT_MINUTES;
              return (
                <button
                  key={m}
                  type="button"
                  aria-label={`${formatMinute(m)} 빈칸`}
                  onClick={() => onSlotPress?.(day, m)}
                  className="absolute inset-x-0 focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-navy"
                  style={{ top: m * PX_PER_MIN, height: SLOT_MINUTES * PX_PER_MIN }}
                />
              );
            })}
          {allDayOff && (
            <div className="absolute inset-0 rounded-sm bg-fill">
              <Pill top={initialMinute + 16}>하루 종일 불가능</Pill>
            </div>
          )}
          {segments.map((s) => (
            <Block key={`${s.event.id}-${s.start}`} seg={s} onPress={onEventPress} />
          ))}
          {isEmpty && emptyHint && <Pill top={initialMinute + 30}>{emptyHint}</Pill>}
        </div>
      </div>

      {/* 다음날 00:00~02:00 미리보기 (흐리게) */}
      <div aria-label={`다음날 ${formatDay(nextDay)} 미리보기`} className="opacity-45">
        <div className="flex items-center gap-2 pb-1 pt-1.5">
          <span className="text-caption font-bold text-sub">{formatDay(nextDay)} · 다음날</span>
          <span className="h-px flex-1 bg-border" />
        </div>
        <div className="relative" style={{ height: NEXT_DAY_PREVIEW * PX_PER_MIN }}>
          <Grid minutes={NEXT_DAY_PREVIEW} />
          <div className="absolute inset-y-0 right-0" style={{ left: LABEL_W }}>
            {preview.map((s) => (
              <Block key={`${s.event.id}-${s.start}`} seg={{ ...s, end: Math.min(s.end, NEXT_DAY_PREVIEW) }} />
            ))}
          </div>
        </div>
      </div>
      <div ref={sentinel} className="h-6" aria-hidden />
    </div>
  );
}

/** 시간 줄: 정시는 실선 + 시각, 30분은 점선 */
function Grid({ minutes = DAY_MINUTES }: { minutes?: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {Array.from({ length: minutes / SLOT_MINUTES }, (_, i) => {
        const m = i * SLOT_MINUTES;
        const hour = m % 60 === 0;
        return (
          <div key={m} className="absolute inset-x-0 flex" style={{ top: m * PX_PER_MIN }}>
            <span className="-translate-y-[7px] text-[11px] leading-[14px] text-sub" style={{ width: LABEL_W }}>
              {hour && i > 0 ? formatMinute(m) : ""}
            </span>
            <span className={`flex-1 border-t border-line ${hour ? "" : "border-dashed"}`} />
          </div>
        );
      })}
    </div>
  );
}

function Pill({ top, children }: { top: number; children: React.ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 flex justify-center" style={{ top: top * PX_PER_MIN }}>
      <span className="rounded-full bg-surface px-3.5 py-1.5 text-caption font-semibold text-sub shadow-[0_0_0_1px_var(--color-line)]">
        {children}
      </span>
    </div>
  );
}

const BLOCK_LOOK: Record<TimetableEvent["kind"], string> = {
  mine: "bg-fill text-ink shadow-[inset_2px_0_0_var(--color-gray-strong)]",
  meeting: "bg-navy text-white",
  available: "bg-navy text-white",
};

function Block({ seg, onPress }: { seg: DaySegment<TimetableEvent>; onPress?: (e: TimetableEvent) => void }) {
  const { event: e, start, end, fromPrevDay, toNextDay } = seg;
  const height = Math.max((end - start) * PX_PER_MIN, 22);
  const time = fromPrevDay ? `~ ${formatMinute(e.end - DAY_MINUTES)} 이어짐` : formatRange(e.start, e.end);
  const short = height < 44;
  const round = `${fromPrevDay ? "rounded-t-none" : ""} ${toNextDay ? "rounded-b-none" : ""}`;
  const content = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="truncate text-caption font-bold">
          {e.title}
          {short && <span className="ml-1.5 font-medium opacity-80">{time}</span>}
        </span>
        {e.note && <span className={`shrink-0 text-[11px] font-bold ${e.kind === "mine" ? "text-navy" : "text-lime"}`}>{e.note}</span>}
      </span>
      {!short && <span className="block truncate text-[11px] font-medium opacity-80">{time}</span>}
    </>
  );
  const cls = `absolute inset-x-1 flex flex-col justify-start overflow-hidden rounded-sm px-2.5 py-1.5 text-left ${BLOCK_LOOK[e.kind]} ${round} ${fromPrevDay ? "opacity-80" : ""}`;
  const style = { top: start * PX_PER_MIN + 1, height: height - 2 };
  return onPress ? (
    <button type="button" className={cls} style={style} onClick={() => onPress(e)} aria-label={`${e.title}, ${formatRange(e.start, e.end)}`}>
      {content}
    </button>
  ) : (
    <div className={cls} style={style}>
      {content}
    </div>
  );
}
