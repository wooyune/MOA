// 날짜·시간 도우미 (C-01 시간표, 캘린더 공통)
// 날짜는 "YYYY-MM-DD" 문자열(DateKey), 시간은 그날 00:00부터의 분(minute)으로 다룹니다.
// 자정을 넘는 일정은 end가 1440을 넘을 수 있어요(예: 22:00~01:00 → start 1320, end 1500).

export type DateKey = string;

export const DAY_MINUTES = 24 * 60;
export const SLOT_MINUTES = 30;
export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

const pad = (n: number) => String(n).padStart(2, "0");

export function toKey(d: Date): DateKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(key: DateKey): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: DateKey, days: number): DateKey {
  const d = fromKey(key);
  d.setDate(d.getDate() + days);
  return toKey(d);
}

export function todayKey(): DateKey {
  return toKey(new Date());
}

/** 990 → "16:30", 1500 → "다음날 01:00" (nextDayLabel=false면 "25:00" 대신 "01:00") */
export function formatMinute(min: number, nextDayLabel = true): string {
  const next = min > DAY_MINUTES || (min === DAY_MINUTES && !nextDayLabel);
  const m = next ? min - DAY_MINUTES : min;
  const text = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  return next && nextDayLabel ? `다음날 ${text}` : text;
}

/** "18:00 ~ 20:00", 자정을 넘으면 "22:00 ~ 다음날 01:00" */
export function formatRange(start: number, end: number): string {
  return `${formatMinute(start)} ~ ${formatMinute(end)}`;
}

/** "12월 18일 (금)" */
export function formatDay(key: DateKey): string {
  const d = fromKey(key);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
}

/** "12월 18일 금요일" */
export function formatDayLong(key: DateKey): string {
  const d = fromKey(key);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일`;
}

export type YearMonth = { year: number; month: number }; // month: 1~12

export function addMonths({ year, month }: YearMonth, n: number): YearMonth {
  const i = year * 12 + (month - 1) + n;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

export function monthOf(key: DateKey): YearMonth {
  const d = fromKey(key);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

/** 두 달 사이의 개월 수 (b - a) */
export function monthDiff(a: YearMonth, b: YearMonth): number {
  return (b.year - a.year) * 12 + (b.month - a.month);
}

/** 달력에 그릴 주(週) 목록. 일요일 시작, 앞뒤 달의 날짜로 빈칸을 채움 */
export function monthWeeks({ year, month }: YearMonth): DateKey[][] {
  const first = new Date(year, month - 1, 1);
  const start = toKey(new Date(year, month - 1, 1 - first.getDay()));
  const days = new Date(year, month, 0).getDate();
  const count = Math.ceil((first.getDay() + days) / 7);
  return Array.from({ length: count }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
}

/** 시간표에 올리는 일정 하나. end는 1440을 넘을 수 있음(다음날까지 이어짐) */
export type TimedEvent = { id: string; date: DateKey; start: number; end: number };

export type DaySegment<E extends TimedEvent> = {
  event: E;
  /** 이 날 안에서의 시작·끝(0~1440) */
  start: number;
  end: number;
  /** 전날에서 이어진 조각 */
  fromPrevDay: boolean;
  /** 다음날로 이어지는 조각 */
  toNextDay: boolean;
};

/**
 * C-01 자정 처리: 그날 보여줄 조각으로 나눕니다.
 * 22:00~02:00 → 그날 22:00~24:00(toNextDay) + 다음날 00:00~02:00(fromPrevDay). 계산은 원래 일정으로 이어서 해요.
 */
export function segmentsForDay<E extends TimedEvent>(events: E[], day: DateKey): DaySegment<E>[] {
  const prev = addDays(day, -1);
  const out: DaySegment<E>[] = [];
  for (const e of events) {
    if (e.date === day) {
      out.push({ event: e, start: e.start, end: Math.min(e.end, DAY_MINUTES), fromPrevDay: false, toNextDay: e.end > DAY_MINUTES });
    } else if (e.date === prev && e.end > DAY_MINUTES) {
      out.push({ event: e, start: 0, end: e.end - DAY_MINUTES, fromPrevDay: true, toNextDay: false });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
