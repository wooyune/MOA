import { addDays, DAY, diffDays, durationLabel, range, weekday, WEEKDAYS, hhmm, type DateStr } from "./time";

// ───────────────────────── 타입 ─────────────────────────
export type EventRow = {
  id: string;
  /** 반복 일정을 쪼개도 같은 묶음 id (나의 기록 원본 키) */
  series_id?: string | null;
  user_id?: string;
  kind: "personal" | "meeting";
  title: string | null;
  date: DateStr;
  start_min: number;
  end_min: number;
  /** 기간 일정: 시작 날짜 0시부터 끝까지의 분. null이면 하루(자정 넘김 포함)·반복 일정 */
  period_end_min?: number | null;
  repeat_days: number[] | null;
  repeat_until: DateStr | null;
  exceptions: DateStr[] | null;
  scope_room_id?: string | null;
  /** 홈 캘린더 색 (null = 회색) */
  color?: string | null;
  category_id?: string | null;
  memo?: string | null;
  /** 시간을 정하지 않은 일정 (시간 칸은 0~24시로 채워 둠) */
  all_day?: boolean;
  /** 시간 없는 일정이 그날 모임을 막는지 */
  blocks_day?: boolean;
  meeting_room_id?: string | null;
  meeting?: { name: string; game: string; playtime: number; members: { name: string; host?: boolean }[] } | null;
};

/** 하루 시간표에 놓일 조각. 자정을 넘는 일정은 날짜별로 나눠 보여줍니다. */
export type Segment = {
  event: EventRow;
  /** 일정이 시작한 날짜 (반복 일정이면 이번 회차) */
  occurrence: DateStr;
  start: number;
  end: number;
  /** 전날에서 이어진 조각 */
  continued: boolean;
};

/** active: 평소 플레이 가능 시간(시작부터 끝까지)으로 저장한 값. 없으면 "시작할 수 있는 시간"으로 저장한 예전 값 (0041) */
export type RoutineRule = { days: number[]; start: number; end: number; active?: true };
export type Routine = RoutineRule[];

// ───────────────────────── 일정 ─────────────────────────
export function occursOn(ev: EventRow, date: DateStr): boolean {
  if (!ev.repeat_days || ev.repeat_days.length === 0) return ev.date === date;
  if (date < ev.date) return false;
  if (ev.repeat_until && date > ev.repeat_until) return false;
  if (ev.exceptions?.includes(date)) return false;
  return ev.repeat_days.includes(weekday(date));
}

/** 기간 일정이 그날 차지하는 시간과 며칠째인지. 기간 일정이 아니거나 그날이 밖이면 null. 끝이 00:00이면 그날은 밖 */
export function periodOn(ev: EventRow, date: DateStr): { start: number; end: number; nth: number; total: number } | null {
  if (!ev.period_end_min) return null;
  const i = diffDays(ev.date, date);
  const total = Math.ceil(ev.period_end_min / DAY);
  if (i < 0 || i >= total) return null;
  return { start: i ? 0 : ev.start_min, end: Math.min(ev.period_end_min - i * DAY, DAY), nth: i + 1, total };
}

/** 기간 입력(시작·종료 날짜와 시각) → 저장 값. 24시간 안의 일정은 지금과 같은 하루 일정으로 저장. 종료가 시작보다 늦지 않으면 null */
export function periodDraft(from: DateStr, to: DateStr, time: { start: number; end: number } | null) {
  const days = diffDays(from, to);
  if (!time) {
    if (days < 0) return null;
    return { date: from, start_min: 0, end_min: DAY, all_day: true, period_end_min: days ? (days + 1) * DAY : null };
  }
  const end = days * DAY + time.end;
  if (end <= time.start) return null;
  if (end - time.start <= DAY) return { date: from, start_min: time.start, end_min: end, all_day: false, period_end_min: null };
  return { date: from, start_min: time.start, end_min: DAY, all_day: false, period_end_min: end };
}

export type MeetingCategoryRow = { room_id: string; category: { id: string; color: string | null } | null };

/** 확정 모임에 내가 고른 카테고리와 그 색을 붙임 */
export function withMeetingCategories(events: EventRow[], rows: MeetingCategoryRow[]): EventRow[] {
  const by = new Map(rows.map((r) => [r.room_id, r.category]));
  return events.map((ev) => {
    const c = ev.kind === "meeting" && ev.meeting_room_id ? by.get(ev.meeting_room_id) : null;
    return c ? { ...ev, category_id: c.id, color: c.color } : ev;
  });
}

/** 남색으로 그릴 확정 모임. 카테고리를 고른 모임은 그 색으로 그리고 "모임" 표시만 따로 붙임 */
export const isNavyMeeting = (ev: EventRow) => ev.kind === "meeting" && !ev.category_id;

export function isRepeating(ev: EventRow) {
  return !!ev.repeat_days && ev.repeat_days.length > 0;
}

/** 그날 보이는 일정 조각 (전날 밤에 시작해 넘어온 것 포함) */
export function segmentsOn(events: EventRow[], date: DateStr): Segment[] {
  const prev = addDays(date, -1);
  const out: Segment[] = [];
  for (const ev of events) {
    if (ev.all_day) continue; // 시간 없는 일정은 untimedOn으로
    if (ev.period_end_min) {
      const p = periodOn(ev, date);
      if (p) out.push({ event: ev, occurrence: ev.date, start: p.start, end: p.end, continued: p.nth > 1 });
      continue;
    }
    if (occursOn(ev, date)) {
      out.push({ event: ev, occurrence: date, start: ev.start_min, end: Math.min(ev.end_min, DAY), continued: false });
    }
    if (ev.end_min > DAY && occursOn(ev, prev)) {
      out.push({ event: ev, occurrence: prev, start: 0, end: ev.end_min - DAY, continued: true });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** 그날 시간 없는 일정 */
export function untimedOn(events: EventRow[], date: DateStr): EventRow[] {
  return events.filter((ev) => ev.all_day && (ev.period_end_min ? periodOn(ev, date) : occursOn(ev, date)));
}

// ── 달력 표시용 목록과 시간 점유용 목록은 따로 둡니다 ──
// 표시용(marksOn·weekCellItems·periodLines): 시간이 있는 일정은 시작 날짜에만, 시간 없는 기간 일정은 기간 전체에.
// 점유용(segmentsOn·occupiedOn·busyMap): 실제로 차지하는 시간 그대로. 자정을 넘기면 다음 날도 막힘.

/** 달력의 꽃 색·일정 개수에 셀 일정 */
export function marksOn(events: EventRow[], date: DateStr): EventRow[] {
  return [...events.filter((ev) => !ev.all_day && occursOn(ev, date)).sort((a, b) => a.start_min - b.start_min), ...untimedOn(events, date)];
}

/** 여러 날에 걸친 시간 없는 일정 (연결선·막대로 그림) */
export const isUntimedPeriod = (ev: EventRow) => !!ev.all_day && !!ev.period_end_min;

/** 한 주(7일)에 그릴 기간 일정 줄. 칸 번호 0~6, 겹치면 lane을 나누고 max줄까지만 */
export type PeriodLine = { event: EventRow; from: number; to: number; starts: boolean; ends: boolean; lane: number };
export function periodLines(events: EventRow[], week: DateStr, max = 2): PeriodLine[] {
  const out: PeriodLine[] = [];
  const free: number[] = [];
  const list = events.filter(isUntimedPeriod).sort((a, b) => a.date.localeCompare(b.date) || b.period_end_min! - a.period_end_min!);
  for (const event of list) {
    const first = diffDays(week, event.date);
    const last = first + event.period_end_min! / DAY - 1;
    if (last < 0 || first > 6) continue;
    const from = Math.max(0, first);
    const to = Math.min(6, last);
    let lane = 0;
    while ((free[lane] ?? 0) > from) lane++;
    if (lane >= max) continue;
    free[lane] = to + 1;
    out.push({ event, from, to, starts: first >= 0, ends: last <= 6, lane });
  }
  return out;
}

/**
 * 주 보기 한 칸에 보일 일정: 시간 없는 일정 → 시작 시간순. 시간이 있는 일정은 시작 날짜에만.
 * 자리(max)가 모자라면 확정 모임은 모두 남기고 내 일정부터 "+N"(more)으로 접음. 시간 없는 기간 일정은 막대로 따로 그림
 */
export function weekCellItems(events: EventRow[], date: DateStr, max = 2): { items: { event: EventRow; timed: boolean }[]; more: number } {
  const marks = marksOn(events, date).filter((ev) => !isUntimedPeriod(ev));
  const all = [...marks.filter((ev) => ev.all_day), ...marks.filter((ev) => !ev.all_day)].map((event) => ({ event, timed: !event.all_day }));
  let room = Math.max(0, max - all.filter((i) => i.event.kind === "meeting").length);
  const items = all.filter((i) => i.event.kind === "meeting" || room-- > 0);
  return { items, more: all.length - items.length };
}

/** 일정 하나가 실제로 차지하는 시간. s·e는 date 0시부터의 분(기간 일정은 하루치 조각), from·to는 보고 있는 날 0시 기준 */
export type Occupied = { event: EventRow; date: DateStr; s: number; e: number; from: number; to: number };

/** 그날 0시부터 span분 안에 걸치는 일정 (전날 밤에서 넘어온 것, 다음 날 새벽 포함). 모임을 막지 않는 일정은 뺌 */
export function occupiedOn(events: EventRow[], date: DateStr, span = 2 * DAY): Occupied[] {
  const out: Occupied[] = [];
  for (const event of events) {
    if (event.all_day && !event.blocks_day) continue;
    for (let i = -1; i * DAY < span; i++) {
      const d = addDays(date, i);
      const p = event.period_end_min ? periodOn(event, d) : occursOn(event, d) ? { start: event.start_min, end: event.end_min } : null;
      if (!p) continue;
      const from = i * DAY + p.start;
      const to = i * DAY + p.end;
      if (to > 0 && from < span) out.push({ event, date: d, s: p.start, e: p.end, from, to });
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

/** 일정이 처음부터 끝까지 걸리는 시간(분) */
export const lengthOf = (ev: EventRow) => (ev.period_end_min ?? ev.end_min) - ev.start_min;

/** 360 → "총 6시간", 4560 → "총 3일 4시간" */
export function elapsedLabel(min: number): string {
  const d = Math.floor(min / DAY);
  const rest = min % DAY;
  return `총 ${[d ? `${d}일` : "", rest || !d ? durationLabel(rest) : ""].filter(Boolean).join(" ")}`;
}

/** 기간 일정: "7.20 ~ 7.23" (끝이 00:00이면 그 전날까지) */
export function periodRangeLabel(ev: EventRow): string {
  const md = (d: DateStr) => `${Number(d.slice(5, 7))}.${Number(d.slice(8))}`;
  return `${md(ev.date)} ~ ${md(addDays(ev.date, Math.ceil((ev.period_end_min ?? ev.end_min) / DAY) - 1))}`;
}

export function hasEventOn(events: EventRow[], date: DateStr) {
  return segmentsOn(events, date).length > 0 || untimedOn(events, date).length > 0;
}

export function repeatLabel(days: number[] | null): string {
  if (!days || days.length === 0) return "반복 안 함";
  const sorted = [...days].sort();
  if (sorted.length === 7) return "매일";
  if (sorted.join() === "1,2,3,4,5") return "평일마다";
  if (sorted.join() === "0,6") return "주말마다";
  return "매주 " + ordered(sorted).map((d) => WEEKDAYS[d]).join("·");
}

/** 월요일부터 보이게 정렬 */
export function ordered(days: number[]) {
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

// ───────────────────────── 루틴 ─────────────────────────
export const ROUTINE_PRESETS: { key: string; label: string; desc: string; rule: RoutineRule }[] = [
  { key: "weekday", label: "평일 저녁", desc: "월~금 19:00 ~ 23:00", rule: { days: [1, 2, 3, 4, 5], start: 19 * 60, end: 23 * 60 } },
  { key: "weekend", label: "주말 오후", desc: "토·일 13:00 ~ 19:00", rule: { days: [0, 6], start: 13 * 60, end: 19 * 60 } },
  { key: "night", label: "매일 밤", desc: "매일 21:00 ~ 01:00", rule: { days: [0, 1, 2, 3, 4, 5, 6], start: 21 * 60, end: 25 * 60 } },
  { key: "allday", label: "하루 종일", desc: "언제든 괜찮아요", rule: { days: [0, 1, 2, 3, 4, 5, 6], start: 0, end: 24 * 60 } },
];
/** 다른 프리셋과 같이 고를 수 없는 프리셋 (하루 종일은 나머지를 다 덮음) */
export const EXCLUSIVE_PRESET = "allday";

/** 평소 플레이 가능 시간으로 저장한 루틴인지. 예전 값은 본인이 다시 저장할 때까지 예전처럼 계산 */
export const isActive = (rules: Routine | null | undefined) => !!rules?.length && rules.every((r) => r.active === true);
/** 저장할 때 평소 플레이 가능 시간이라고 표시 */
export const asActive = (rules: Routine): Routine => rules.map((r) => ({ ...r, active: true }));

/** 요일별 하나의 시간대로 합칩니다. 같은 요일이 겹치면 더 넓은 시간으로 */
export function routineByDay(rules: Routine): (null | { start: number; end: number })[] {
  const out: (null | { start: number; end: number })[] = Array(7).fill(null);
  for (const r of rules) {
    for (const d of r.days) {
      const cur = out[d];
      out[d] = cur ? { start: Math.min(cur.start, r.start), end: Math.max(cur.end, r.end) } : { start: r.start, end: r.end };
    }
  }
  return out;
}

/** 요일별 시간대를 같은 시간끼리 묶은 줄로 (월요일 순) */
export function groupRoutine(byDay: (null | { start: number; end: number })[]): Routine {
  const groups: Routine = [];
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const t = byDay[d];
    if (!t) continue;
    const g = groups.find((x) => x.start === t.start && x.end === t.end);
    if (g) g.days.push(d);
    else groups.push({ days: [d], start: t.start, end: t.end });
  }
  return groups;
}

export function daysLabel(days: number[]): string {
  const s = [...days].sort().join();
  if (s === "0,1,2,3,4,5,6") return "매일";
  if (s === "1,2,3,4,5") return "평일 · 월~금";
  if (s === "0,6") return "주말 · 토·일";
  const o = ordered(days);
  // 이어진 요일은 "월~수"로
  const idx = o.map((d) => (d + 6) % 7);
  const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (contiguous && o.length >= 3) return `${WEEKDAYS[o[0]]}~${WEEKDAYS[o[o.length - 1]]}`;
  return o.map((d) => WEEKDAYS[d]).join("·");
}

export function routineSummary(rules: Routine | null | undefined): string {
  if (!rules || rules.length === 0) return "";
  return groupRoutine(routineByDay(rules))
    .map((g) => `${daysLabel(g.days).split(" · ")[0]} ${hhmm(g.start)} ~ ${g.end === DAY ? "24:00" : hhmm(g.end)}`)
    .join(" / ");
}

/** 그날 시간표에 보이는 루틴 배경 조각 (전날 밤에서 넘어온 것 포함) */
export function routineSegments(rules: Routine | null | undefined, date: DateStr): { start: number; end: number }[] {
  if (!rules || rules.length === 0) return [];
  const byDay = routineByDay(rules);
  const out: { start: number; end: number }[] = [];
  const t = byDay[weekday(date)];
  if (t) out.push({ start: t.start, end: Math.min(t.end, DAY) });
  const p = byDay[weekday(addDays(date, -1))];
  if (p && p.end > DAY) out.push({ start: 0, end: p.end - DAY });
  return out;
}

// ───────────────────────── 30분 칸 지도 ─────────────────────────
// 모임방 계산은 날짜 범위 시작일 00:00부터 30분 칸 번호로 합니다. 자정을 넘는 시간도 끊기지 않습니다.

export class SlotMap {
  readonly base: DateStr;
  readonly days: number;
  readonly bits: Uint8Array;
  constructor(base: DateStr, days: number) {
    this.base = base;
    this.days = days;
    this.bits = new Uint8Array(days * 48);
  }
  index(date: DateStr, min: number) {
    return diffDays(this.base, date) * 48 + Math.floor(min / 30);
  }
  /** [date start, date end) 를 v로 칠함 (end가 1440을 넘으면 다음날로 이어짐) */
  set(date: DateStr, start: number, end: number, v: 0 | 1) {
    const a = Math.max(0, this.index(date, start));
    const b = Math.min(this.bits.length, this.index(date, 0) + Math.ceil(end / 30));
    for (let i = a; i < b; i++) this.bits[i] = v;
  }
  get(i: number) {
    return i >= 0 && i < this.bits.length ? this.bits[i] : 0;
  }
  /** i부터 n칸이 모두 1인지 */
  run(i: number, n: number) {
    if (i < 0 || i + n > this.bits.length) return false;
    for (let k = i; k < i + n; k++) if (!this.bits[k]) return false;
    return true;
  }
  /** 그날 안에서 1인 구간들 [start, end) (분) */
  segmentsOn(date: DateStr): { start: number; end: number }[] {
    const o = diffDays(this.base, date) * 48;
    const out: { start: number; end: number }[] = [];
    let s = -1;
    for (let k = 0; k <= 48; k++) {
      const on = k < 48 && this.get(o + k) === 1;
      if (on && s < 0) s = k;
      if (!on && s >= 0) {
        out.push({ start: s * 30, end: k * 30 });
        s = -1;
      }
    }
    return out;
  }
  clone() {
    const m = new SlotMap(this.base, this.days);
    m.bits.set(this.bits);
    return m;
  }
}

/** 일정·종일 불가능을 칸 지도에 칠함 */
export function busyMap(base: DateStr, days: number, events: EventRow[], dayOffs: DateStr[]): SlotMap {
  const m = new SlotMap(base, days);
  const from = addDays(base, -1);
  const to = addDays(base, days - 1);
  for (const date of range(from, to)) {
    for (const ev of events) if (!ev.period_end_min && (!ev.all_day || ev.blocks_day) && occursOn(ev, date)) m.set(date, ev.start_min, ev.end_min, 1);
  }
  for (const ev of events) if (ev.period_end_min && (!ev.all_day || ev.blocks_day)) m.set(ev.date, ev.start_min, ev.period_end_min, 1);
  for (const d of dayOffs) m.set(d, 0, DAY, 1);
  return m;
}

/** 같은 날짜의 겹치는 줄을 합침 */
export function mergeRows(rows: { date: DateStr; start_min: number; end_min: number }[]) {
  const by = new Map<DateStr, { start_min: number; end_min: number }[]>();
  for (const r of rows) {
    const list = by.get(r.date) ?? [];
    list.push({ start_min: r.start_min, end_min: r.end_min });
    by.set(r.date, list);
  }
  const out: { date: DateStr; start_min: number; end_min: number }[] = [];
  for (const [date, list] of by) {
    list.sort((a, b) => a.start_min - b.start_min);
    let cur = { ...list[0] };
    for (const r of list.slice(1)) {
      if (r.start_min <= cur.end_min) cur.end_min = Math.max(cur.end_min, r.end_min);
      else {
        out.push({ date, ...cur });
        cur = { ...r };
      }
    }
    out.push({ date, ...cur });
  }
  return out;
}
