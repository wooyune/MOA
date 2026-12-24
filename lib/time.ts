// 날짜는 "YYYY-MM-DD" 글자로, 시각은 그날 00:00부터 몇 분인지로 다룹니다 (30분 단위).
// 사용자는 한국에 있다고 보고 브라우저 시간대를 그대로 씁니다.

export type DateStr = string;

export const SLOT = 30;
export const DAY = 1440;
export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

const pad = (n: number) => String(n).padStart(2, "0");

export function toDateStr(d: Date): DateStr {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDate(s: DateStr): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function today(): DateStr {
  return toDateStr(new Date());
}

export function addDays(s: DateStr, n: number): DateStr {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

export function addMonths(s: DateStr, n: number): DateStr {
  const d = parseDate(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toDateStr(d);
}

/** b - a (일) */
export function diffDays(a: DateStr, b: DateStr): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000);
}

export function weekday(s: DateStr): number {
  return parseDate(s).getDay();
}

export function monthStart(s: DateStr): DateStr {
  return s.slice(0, 8) + "01";
}

export function monthEnd(s: DateStr): DateStr {
  const d = parseDate(s);
  return toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

/** 그 주의 일요일 */
export function weekStart(s: DateStr): DateStr {
  return addDays(s, -weekday(s));
}

/** 달력 칸 (일요일 시작, 6주 또는 필요한 만큼) */
export function monthGrid(month: DateStr): DateStr[] {
  const first = monthStart(month);
  const start = weekStart(first);
  const end = addDays(weekStart(monthEnd(month)), 6);
  const out: DateStr[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

export function range(from: DateStr, to: DateStr): DateStr[] {
  const out: DateStr[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 840 → "14:00", 1500 → "01:00" */
export function hhmm(min: number): string {
  const m = ((min % DAY) + DAY) % DAY;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** 끝 시각 표시: 1440 → "24:00", 1500 → "다음날 01:00" */
export function endLabel(end: number, { short = false } = {}): string {
  if (end === DAY) return "24:00";
  if (end > DAY) return short ? hhmm(end) : `다음날 ${hhmm(end)}`;
  return hhmm(end);
}

export function rangeLabel(start: number, end: number): string {
  return `${hhmm(start)} ~ ${end === DAY ? "24:00" : hhmm(end)}`;
}

/** 90 → "1시간 30분" */
export function durationLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m}분`;
  return m ? `${h}시간 ${m}분` : `${h}시간`;
}

/** "12월 15일 (화)" */
export function dateLabel(s: DateStr): string {
  const d = parseDate(s);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
}

/** 저장된 때를 날짜로: "오늘", "12월 15일", 올해가 아니면 "2025년 12월 15일" */
export function dayLabel(iso: string): string {
  const s = toDateStr(new Date(iso));
  const t = today();
  if (s === t) return "오늘";
  const [y, m, d] = s.split("-").map(Number);
  return `${s.slice(0, 4) === t.slice(0, 4) ? "" : `${y}년 `}${m}월 ${d}일`;
}

/** "12/17 (목)" */
export function shortDate(s: DateStr): string {
  const d = parseDate(s);
  return `${d.getMonth() + 1}/${d.getDate()} (${WEEKDAYS[d.getDay()]})`;
}

/** "2026년 12월" */
export function monthLabel(s: DateStr): string {
  const d = parseDate(s);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
}

/** D-day 배지 글자 */
export function dday(s: DateStr): string {
  const n = diffDays(today(), s);
  return n === 0 ? "D-DAY" : n > 0 ? `D-${n}` : `D+${-n}`;
}

/** 지금 시각(분) */
export function nowMin(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

/** 상대 시간: "방금", "3분 전", "2시간 전", "어제", "12/10" */
export function ago(iso: string): string {
  const t = new Date(iso);
  const sec = (Date.now() - t.getTime()) / 1000;
  if (sec < 60) return "방금";
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`;
  const d = toDateStr(t);
  if (d === today()) return `${Math.floor(sec / 3600)}시간 전`;
  if (d === addDays(today(), -1)) return `어제 ${hhmm(t.getHours() * 60 + t.getMinutes())}`;
  return `${t.getMonth() + 1}/${t.getDate()}`;
}

/** 0~1410 사이 30분 단위 시각 목록 */
export const TIMES = Array.from({ length: 48 }, (_, i) => i * SLOT);
