"use client";

import { useRef, type ReactNode } from "react";
import Icon from "@/components/common/Icon";
import { WEEKDAYS, fromKey, monthDiff, monthOf, monthWeeks, todayKey, type DateKey, type YearMonth } from "@/lib/time";

/** 모임방 날짜 상태 (R-03/R-04). 홈에서는 쓰지 않음 */
export type RoomDayStatus =
  | { kind: "all" } // 전원 가능: 네이비
  | { kind: "minus1" } // 1명만 안 됨: 하늘 + "-1" 배지
  | { kind: "enough"; label: string } // 최소 인원 이상: 연하늘 + "4/6"
  | { kind: "short" }; // 최소 인원 미만: 회색

export type DayMark = {
  /** 홈: 점. meeting = 확정된 모임(네이비), mine = 내 일정(회색) */
  dots?: ("meeting" | "mine")[];
  /** 종일 불가능: 회색 칸 + "불가" */
  off?: boolean;
  room?: RoomDayStatus;
};

type Props = {
  month: YearMonth;
  selected?: DateKey;
  /** 테스트·서버 렌더용으로 바꿀 수 있음. 기본은 오늘 */
  today?: DateKey;
  marks?: Record<DateKey, DayMark>;
  onSelect?: (day: DateKey) => void;
  /** 날짜 0.5초 길게 누르기 (홈: 종일 불가능 켜기·끄기) */
  onLongPress?: (day: DateKey) => void;
  /** ‹ › 또는 옆으로 밀기 */
  onMonthChange?: (month: YearMonth) => void;
  /** 고를 수 있는 범위 (모임방 날짜 범위, 홈은 ±12개월). 밖은 흐리게, 누를 수 없음 */
  min?: DateKey;
  max?: DateKey;
  /** 제목 옆 ! 버튼 (색 설명). 주면 버튼이 보임 */
  onInfo?: () => void;
  /** 제목 자리 대신 쓸 글자 (주 보기 "12월 13일 ~ 19일" 등) */
  title?: string;
  /** ‹ › 앞에 붙일 것 (홈의 월/주 전환 등) */
  toolbar?: ReactNode;
};

const LONG_PRESS_MS = 500;
const MOVE_CANCEL_PX = 8;
const SWIPE_PX = 50;

/**
 * C-01 월 캘린더. 홈(H-01)은 점과 종일 불가능만, 모임방(R-03)은 날짜 상태(전원/-1/4/6/회색)를 보여줘요.
 * - 오늘: 라임 칸 / 고른 날: 네이비 테두리 / 다른 달: 흐린 글자 / 일요일: 빨간 글자
 * - 달 넘기기: ‹ › 또는 달력을 옆으로 밀기. 이번 달이 아니면 라임 [오늘] 버튼
 */
export default function MonthCalendar({
  month,
  selected,
  today = todayKey(),
  marks = {},
  onSelect,
  onLongPress,
  onMonthChange,
  min,
  max,
  onInfo,
  title,
  toolbar,
}: Props) {
  const weeks = monthWeeks(month);
  const press = useRef<{ x: number; y: number; timer?: ReturnType<typeof setTimeout>; fired: boolean; key?: DateKey } | null>(null);
  const thisMonth = monthOf(today);
  const notThisMonth = monthDiff(thisMonth, month) !== 0;
  const minMonth = min ? monthOf(min) : undefined;
  const maxMonth = max ? monthOf(max) : undefined;
  const canPrev = !minMonth || monthDiff(minMonth, month) > 0;
  const canNext = !maxMonth || monthDiff(month, maxMonth) > 0;

  const go = (n: number) => {
    if ((n < 0 && !canPrev) || (n > 0 && !canNext)) return;
    const i = month.year * 12 + month.month - 1 + n;
    onMonthChange?.({ year: Math.floor(i / 12), month: (i % 12) + 1 });
  };

  const clearTimer = () => {
    if (press.current?.timer) clearTimeout(press.current.timer);
  };

  const onPointerDown = (e: React.PointerEvent, key?: DateKey) => {
    clearTimer();
    press.current = { x: e.clientX, y: e.clientY, fired: false, key };
    if (key && onLongPress) {
      press.current.timer = setTimeout(() => {
        if (!press.current) return;
        press.current.fired = true;
        onLongPress(key);
      }, LONG_PRESS_MS);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_CANCEL_PX) clearTimer();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = press.current;
    clearTimer();
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.fired && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
      p.fired = true; // 밀기였으면 누르기로 치지 않음
      go(dx < 0 ? 1 : -1);
    }
  };

  const heading = title ?? `${month.year}년 ${month.month}월`;

  return (
    <section aria-label={`${heading} 달력`} className="select-none">
      <div className="mb-2 flex items-center gap-1">
        <h2 className="text-title2 font-extrabold tracking-[-0.02em]">{heading}</h2>
        {onInfo && (
          <button type="button" onClick={onInfo} aria-label="캘린더 표시 안내" className="flex size-11 items-center justify-center text-faint -mx-1.5">
            <Icon name="info" size={18} />
          </button>
        )}
        {notThisMonth && onMonthChange && (
          <button
            type="button"
            onClick={() => onMonthChange(thisMonth)}
            className="h-7 rounded-full bg-lime px-2.5 text-caption font-bold text-ink"
          >
            오늘
          </button>
        )}
        <span className="flex-1" />
        {toolbar}
        {onMonthChange && (
          <>
            <button
              type="button"
              aria-label="이전 달"
              disabled={!canPrev}
              onClick={() => go(-1)}
              className="flex size-11 items-center justify-center rounded-full text-sub disabled:text-line"
            >
              <Icon name="back" size={20} />
            </button>
            <button
              type="button"
              aria-label="다음 달"
              disabled={!canNext}
              onClick={() => go(1)}
              className="-mr-2 flex size-11 items-center justify-center rounded-full text-sub disabled:text-line"
            >
              <Icon name="forward" size={20} />
            </button>
          </>
        )}
      </div>

      <div
        className="grid touch-pan-y grid-cols-7 gap-x-1 gap-y-[3px]"
        onPointerDown={(e) => {
          if (!(e.target as HTMLElement).closest("[data-day]")) onPointerDown(e);
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          clearTimer();
          press.current = null;
        }}
        onContextMenu={(e) => onLongPress && e.preventDefault()}
      >
        {WEEKDAYS.map((w, i) => (
          <span key={w} aria-hidden className={`h-5 text-center text-caption font-semibold ${i === 0 ? "text-danger-text" : "text-sub"}`}>
            {w}
          </span>
        ))}
        {weeks.flat().map((key) => (
          <DayCell
            key={key}
            day={key}
            mark={marks[key]}
            inMonth={monthDiff(monthOf(key), month) === 0}
            today={key === today}
            selected={key === selected}
            disabled={(min !== undefined && key < min) || (max !== undefined && key > max)}
            onPointerDown={(e) => onPointerDown(e, key)}
            onClick={() => {
              if (press.current?.fired) return;
              onSelect?.(key);
            }}
          />
        ))}
      </div>
    </section>
  );
}

const ROOM_LOOK: Record<RoomDayStatus["kind"], string> = {
  all: "bg-navy text-white font-bold",
  minus1: "bg-sky text-ink font-bold",
  enough: "bg-sky-light text-ink font-bold",
  short: "bg-fill text-gray-text",
};

function DayCell({
  day,
  mark,
  inMonth,
  today,
  selected,
  disabled,
  onPointerDown,
  onClick,
}: {
  day: DateKey;
  mark?: DayMark;
  inMonth: boolean;
  today: boolean;
  selected: boolean;
  disabled: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
  onClick: () => void;
}) {
  const d = fromKey(day);
  const room = inMonth && !disabled ? mark?.room : undefined;
  const off = inMonth && !disabled && mark?.off;

  // 바탕: 모임방 상태 > 종일 불가능 > 오늘(라임)
  const face = room ? ROOM_LOOK[room.kind] : off ? "bg-fill text-gray-text" : today ? "bg-lime font-bold text-ink" : "";
  const color = !inMonth || disabled ? "text-faint" : room || off || today ? "" : d.getDay() === 0 ? "text-danger-text" : "text-ink";

  const label = [
    `${d.getMonth() + 1}월 ${d.getDate()}일`,
    today && "오늘",
    off && "종일 불가능",
    room?.kind === "all" && "전원 가능",
    room?.kind === "minus1" && "1명만 안 됨",
    room?.kind === "enough" && `${room.label} 가능`,
    room?.kind === "short" && "최소 인원 미만",
    mark?.dots?.includes("meeting") && "확정된 모임 있음",
    mark?.dots?.includes("mine") && "내 일정 있음",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <button
      type="button"
      data-day={day}
      disabled={disabled || !inMonth}
      aria-label={label}
      aria-pressed={selected}
      aria-current={today ? "date" : undefined}
      onPointerDown={onPointerDown}
      onClick={onClick}
      className={`relative flex h-11 flex-col items-center gap-1 rounded-md pt-1.5 text-[13px] font-medium leading-tight [@media(max-height:739px)]:gap-0.5 [-webkit-touch-callout:none] [@media(max-height:739px)]:h-9 [@media(max-height:739px)]:pt-1 md:h-16 md:pt-2.5 md:text-body ${face} ${color} ${
        selected ? "shadow-[inset_0_0_0_2px_var(--color-navy)]" : ""
      }`}
    >
      {d.getDate()}
      {room?.kind === "minus1" && <span className="rounded-xs bg-lime px-1 text-[9px] font-extrabold leading-[13px] text-navy">-1</span>}
      {room?.kind === "enough" && <span className="text-[9px] font-extrabold leading-[13px] text-navy">{room.label}</span>}
      {!room && off && <span className="text-[9px] font-bold leading-[13px]">불가</span>}
      {!room && !off && inMonth && mark?.dots && mark.dots.length > 0 && (
        <span aria-hidden className="flex gap-[3px]">
          {mark.dots.slice(0, 3).map((t, i) => (
            <span key={i} className={`size-1.5 rounded-full ${t === "meeting" ? "bg-navy" : "bg-gray-strong"}`} />
          ))}
        </span>
      )}
    </button>
  );
}
