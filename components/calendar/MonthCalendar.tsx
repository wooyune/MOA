"use client";

import { useRef, useState, type ReactNode } from "react";
import Icon from "@/components/common/Icon";
import Flower, { ROOM_TONE, RoomFlower, type RoomTone } from "./Flower";
import MonthPicker from "./MonthPicker";
import type { DayStatus } from "@/lib/avail";
import { eventColor } from "@/lib/eventColors";
import type { PeriodLine } from "@/lib/schedule";
import { addMonths, monthGrid, monthLabel, monthStart, today, weekday, WEEKDAYS, type DateStr } from "@/lib/time";

export type CellLook = {
  /** 칸 바탕·글자 (예: "bg-navy text-white") */
  className?: string;
  /** 날짜 아래 표시 (점, 배지 등) */
  marks?: ReactNode;
  /** 오른쪽 위 작은 배지 ("-1") */
  corner?: ReactNode;
  disabled?: boolean;
  label?: string;
  /** 여러 날을 고를 때: 고른 날 테두리 (selected 하나 대신) */
  picked?: boolean;
  /** 홈: 날짜를 꽃으로 그림. colors는 CSS 색(여럿이면 꽃잎을 나눠 섞음), off = 종일 불가능(일정 색은 점선 꽃 안에 그대로) */
  flower?: { colors: string[]; off?: boolean; status?: DayStatus };
  /** 모임방: 인원에 따른 꽃 색과 꽃 아래 글자("전원", "-1", "4명"). 없는 날은 글자 자리만 비움 */
  room?: { tone: RoomTone; sub?: string };
};

type Props = {
  month: DateStr;
  onMonthChange?: (month: DateStr) => void;
  selected?: DateStr | null;
  onSelect?: (date: DateStr) => void;
  onLongPress?: (date: DateStr) => void;
  look?: (date: DateStr) => CellLook;
  /** 넘길 수 있는 달 (그 달 1일) */
  minMonth?: DateStr;
  maxMonth?: DateStr;
  /** 제목 옆 (! 버튼 등) */
  titleAside?: ReactNode;
  /** 오른쪽 위 ‹ › 앞 (월/주 전환 등) */
  controls?: ReactNode;
  title?: ReactNode;
  /** 칸 높이 */
  size?: "sm" | "md" | "lg";
  /** 이번 달이 아니면 [오늘] 버튼 */
  showToday?: boolean;
  onToday?: () => void;
  /** 홈: 한 주에 그릴 기간 일정 연결선 (꽃 아래 최대 두 줄). 주면 칸이 조금 높아짐 */
  lines?: (week: DateStr) => PeriodLine[];
  /** 다른 달 날짜 숨기기 */
  hideOutside?: boolean;
};

const LINED = "h-[54px] [@media(max-height:739px)]:h-[46px] md:h-[74px]";
const H = { sm: "h-10", md: "h-12 [@media(max-height:739px)]:h-10 md:h-[68px]", lg: "h-14 md:h-[76px]" };

/**
 * C-01 월 캘린더. 홈(점), 모임방(전원 가능·-1·4/6·회색), 친구 시간표에서 같이 씁니다.
 * ‹ › 또는 옆으로 밀어서 달을 넘기고, 길게 누르면 onLongPress (0.5초).
 */
export default function MonthCalendar({
  month,
  onMonthChange,
  selected,
  onSelect,
  onLongPress,
  look,
  minMonth,
  maxMonth,
  titleAside,
  controls,
  title,
  size = "md",
  showToday = true,
  onToday,
  lines,
  hideOutside,
}: Props) {
  const m = monthStart(month);
  const t = today();
  const days = monthGrid(m);
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  const canPrev = !minMonth || m > monthStart(minMonth);
  const canNext = !maxMonth || m < monthStart(maxMonth);
  const [picking, setPicking] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const press = useRef<{ timer: ReturnType<typeof setTimeout> | null; fired: boolean; x: number; y: number }>({ timer: null, fired: false, x: 0, y: 0 });

  const go = (n: number) => {
    if ((n < 0 && !canPrev) || (n > 0 && !canNext)) return;
    onMonthChange?.(addMonths(m, n));
  };

  return (
    <div className="select-none">
      <div className="flex flex-wrap items-center gap-x-1.5 pb-2">
        <h2 className={size === "sm" ? "text-body font-bold" : "text-title2 font-extrabold tracking-[-0.02em]"}>
          {onMonthChange && !title ? (
            // 누르면 년·월 휠이 열려요
            <button type="button" onClick={() => setPicking(true)} aria-label={`${monthLabel(m)}, 년·월 바꾸기`} className="-mx-1 flex min-h-9 items-center gap-0.5 whitespace-nowrap rounded-md px-1 active:bg-fill">
              {monthLabel(m)}
              <Icon name="down" size={size === "sm" ? 16 : 20} className="text-sub" />
            </button>
          ) : (
            (title ?? monthLabel(m))
          )}
        </h2>
        {titleAside}
        {showToday && onToday && monthStart(t) !== m && (
          <button type="button" onClick={onToday} className="h-7 shrink-0 rounded-full bg-lime px-2.5 text-caption font-bold">
            오늘
          </button>
        )}
        <div className="ml-auto flex items-center gap-1">
          {controls}
          {onMonthChange && (
            <>
              <button type="button" aria-label="이전 달" disabled={!canPrev} onClick={() => go(-1)} className="flex size-9 items-center justify-center text-ink disabled:text-faint">
                <Icon name="back" size={20} />
              </button>
              <button type="button" aria-label="다음 달" disabled={!canNext} onClick={() => go(1)} className="flex size-9 items-center justify-center text-ink disabled:text-faint">
                <Icon name="forward" size={20} />
              </button>
            </>
          )}
        </div>
      </div>
      <div className="grid grid-cols-7 pb-1 text-center text-caption text-sub">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={i === 0 ? "text-danger-text" : ""}>
            {w}
          </span>
        ))}
      </div>
      <div
        role="grid"
        aria-label={monthLabel(m)}
        className="flex touch-pan-y flex-col gap-1"
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s || !onMonthChange) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) go(dx < 0 ? 1 : -1);
        }}
      >
        {weeks.map((week) => (
          <div key={week[0]} role="row" className="relative grid grid-cols-7">
            {week.map((d) => {
          const inMonth = d.slice(0, 7) === m.slice(0, 7);
          const l = look?.(d) ?? {};
          const isSel = l.picked ?? selected === d;
          const isToday = d === t;
          const sunday = weekday(d) === 0;
          if (hideOutside && !inMonth) return <span key={d} />;
          const fl = l.flower;
          const base = fl ? "" : l.className ?? (isToday ? "bg-lime" : "");
          const flowerText = fl ? (fl.status && inMonth ? (fl.status === "none" ? "text-gray-text" : sunday ? "text-danger-text" : "text-ink") : fl.off && !fl.colors.length ? "text-gray-text" : inMonth && fl.colors.length && !isToday ? "text-white [text-shadow:0_0_2px_rgba(31,42,68,0.35)]" : sunday ? "text-danger-text" : "text-ink") : "";
          if (l.room) {
            const tone = ROOM_TONE[l.room.tone];
            return (
              <button
                key={d}
                type="button"
                role="gridcell"
                aria-selected={isSel}
                aria-label={`${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일${isToday ? ", 오늘" : ""}${l.label ? ", " + l.label : ""}`}
                disabled={l.disabled}
                onClick={() => onSelect?.(d)}
                className={`relative mx-auto flex h-[58px] w-full max-w-[60px] flex-col items-center text-sm font-bold ${!inMonth || l.disabled ? "opacity-40" : ""}`}
              >
                <span className={`relative flex size-[38px] items-center justify-center ${inMonth ? tone.text : "text-ink"}`}>
                  <RoomFlower tone={inMonth ? l.room.tone : "none"} today={isToday} selected={isSel} />
                  <span className="relative">{Number(d.slice(8))}</span>
                  {inMonth && l.corner && <span className="absolute -right-0.5 -top-0.5 z-[1]">{l.corner}</span>}
                </span>
                <span className={`text-caption font-semibold leading-4 ${tone.sub}`}>{inMonth ? l.room.sub : ""}</span>
              </button>
            );
          }
          return (
            <button
              key={d}
              type="button"
              role="gridcell"
              aria-selected={isSel}
              aria-label={`${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일${isToday ? ", 오늘" : ""}${l.label ? ", " + l.label : ""}`}
              disabled={l.disabled}
              onPointerDown={(e) => {
                if (!onLongPress || l.disabled) return;
                press.current.fired = false;
                press.current.x = e.clientX;
                press.current.y = e.clientY;
                press.current.timer = setTimeout(() => {
                  press.current.fired = true;
                  navigator.vibrate?.(15);
                  onLongPress(d);
                }, 500);
              }}
              onPointerMove={(e) => {
                const p = press.current;
                if (p.timer && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) {
                  clearTimeout(p.timer);
                  p.timer = null;
                }
              }}
              onPointerUp={() => press.current.timer && clearTimeout(press.current.timer)}
              onPointerLeave={() => press.current.timer && clearTimeout(press.current.timer)}
              onContextMenu={(e) => onLongPress && e.preventDefault()}
              onClick={() => {
                if (press.current.fired) {
                  press.current.fired = false;
                  return;
                }
                onSelect?.(d);
              }}
              className={
                fl
                  ? `relative mx-auto flex w-full max-w-[60px] items-center justify-center text-sm font-bold md:max-w-[76px] ${lines ? LINED : H[size]} ${flowerText} ${!inMonth || l.disabled ? "opacity-40" : ""}`
                  : `relative mx-auto flex w-full max-w-[60px] flex-col items-center justify-start gap-0.5 rounded-md pt-1.5 text-sm font-semibold transition-colors md:max-w-[76px] ${H[size]} ${base} ${
                      isSel ? "shadow-[inset_0_0_0_2px_var(--color-navy)]" : ""
                    } ${!inMonth || l.disabled ? "opacity-45" : ""} ${!l.className && sunday ? "text-danger-text" : ""} ${!inMonth && !l.className ? "text-faint" : ""}`
              }
            >
              {fl && <Flower colors={inMonth ? fl.colors : []} status={inMonth ? fl.status : undefined} off={fl.off} today={isToday} selected={isSel} size={size === "md" ? 44 : 40} />}
              <span className="relative">{Number(d.slice(8))}</span>
              {l.marks}
              {l.corner && (
                // 꽃이면 꽃 가운데 기준 오른쪽 위(칸이 넓은 PC에서도 꽃에 붙음), 아니면 칸 모서리
                <span className={`absolute z-[1] ${fl ? "left-[calc(50%+11px)] top-[calc(50%-19px)] md:left-[calc(50%+13px)] md:top-[calc(50%-21px)]" : "-right-1 -top-1.5"}`}>{l.corner}</span>
              )}
            </button>
          );
            })}
            {lines?.(week[0]).map((l) => <Line key={l.event.id} line={l} week={week} month={m} />)}
          </div>
        ))}
      </div>
      {picking && onMonthChange && (
        <MonthPicker
          month={m}
          min={minMonth}
          max={maxMonth}
          onClose={() => setPicking(false)}
          onPick={(v) => {
            setPicking(false);
            if (v !== m) onMonthChange(v);
          }}
        />
      )}
    </div>
  );
}

/** 기간 일정 연결선 한 주 치. 첫날·마지막 날은 칸 가운데에서 둥글게 끝나고, 보고 있는 달 밖은 그리지 않음 */
function Line({ line, week, month }: { line: PeriodLine; week: DateStr[]; month: DateStr }) {
  const inside = (i: number) => week[i].slice(0, 7) === month.slice(0, 7);
  let { from, to } = line;
  while (from <= to && !inside(from)) from++;
  while (to >= from && !inside(to)) to--;
  if (from > to) return null;
  const starts = line.starts && from === line.from;
  const ends = line.ends && to === line.to;
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute h-[3px] ${eventColor(line.event.color).dot} ${line.lane ? "-bottom-1" : "bottom-px"} ${starts ? "rounded-l-full" : ""} ${ends ? "rounded-r-full" : ""}`}
      style={{ left: `${((from + (starts ? 0.5 : 0)) / 7) * 100}%`, right: `${((6 - to + (ends ? 0.5 : 0)) / 7) * 100}%` }}
    />
  );
}

/** 날짜 아래 점들 (확정 모임 = 남색, 내 일정 = 고른 색, 기본 회색) */
export function Dots({ navy = 0, gray = 0, colors }: { navy?: number; gray?: number; colors?: string[] }) {
  const mine = colors ?? Array(gray).fill("bg-gray-strong");
  const list = [...Array(Math.min(navy, 2)).fill("bg-navy"), ...mine.slice(0, 3 - Math.min(navy, 2))];
  if (!list.length) return null;
  return (
    <span className="flex gap-[3px]" aria-hidden>
      {list.map((c, i) => (
        <span key={i} className={`size-[5px] rounded-full ${c}`} />
      ))}
    </span>
  );
}
