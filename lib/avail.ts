import { isActive, occupiedOn, routineByDay, type EventRow, type Occupied, type Routine } from "./schedule";
import { DAY, hhmm, weekday, type DateStr } from "./time";

// 홈 [모임 가능일]: 방식(온라인·오프라인)마다 하루가 되는지를 계산합니다.
// 정한 순서: 그 방식으로 직접 정한 날(avail_days) → 두 방식 모두 불가능(day_offs) → 평소 플레이 가능 시간 → 아직 안 정함.
// 서버(0037 _home_day)와 같은 순서입니다.

export type Mode = "online" | "offline";
/** 여러 날 선택에서는 둘 다 고를 수 있음 */
export type ModeTarget = Mode | "both";
export type AvailKind = "all" | "time" | "off";
/** 가능한 시간에 포함하기로 한 개인 일정. 화면에서 본 그 시간일 때만 유효 */
export type Keep = { id: string; date: DateStr; s: number; e: number };
export type AvailDay = { date: DateStr; mode: Mode; kind: AvailKind; start_min: number | null; end_min: number | null; keep: Keep[] };

export const MODE_NAME: Record<ModeTarget, string> = { online: "온라인", offline: "오프라인", both: "온라인 · 오프라인" };
export const modesOf = (t: ModeTarget): Mode[] => (t === "both" ? ["online", "offline"] : [t]);
export const otherMode = (m: Mode): Mode => (m === "online" ? "offline" : "online");

export type HomeAvail = {
  days: AvailDay[];
  /** 온라인·오프라인 모두 불가능으로 정한 날 */
  offs: DateStr[];
  routine: Record<Mode, Routine | null>;
  /** 개인 일정 자동 반영 */
  applyEvents: boolean;
};

export type DayStatus = "ok" | "part" | "none" | "unset";
export type DayInfo = {
  status: DayStatus;
  /** 이날만 직접 정한 값. 없으면 평소 시간을 따름 */
  set: AvailKind | null;
  /** 안 되는 이유: 직접 불가능 / 평소 안 되는 요일 / 아직 안 정함 / 일정이 다 덮음 / 시간 미정 확정 모임 */
  why: "off" | "week" | "unset" | "full" | "lock" | null;
  start: number | null;
  end: number | null;
  /** 예전에 "시작할 수 있는 시간"으로 저장한 루틴이라, 끝나는 시간이 아니라 마지막 시작 시간 */
  startOnly: boolean;
  /** 창 안에서 비어 있는 시간 */
  free: { start: number; end: number }[];
  /** 겹쳐서 빠지는 일정 / 겹치지만 빼지 않는 개인 일정 */
  cut: Occupied[];
  skip: Occupied[];
};

export const isMeeting = (o: Occupied) => o.event.kind === "meeting";
/** 날짜만 확정한 모임: 하루 전체를 비워 둠 */
export const isLock = (o: Occupied) => isMeeting(o) && !!o.event.all_day;
export const keepOf = (o: Occupied): Keep => ({ id: o.event.id, date: o.date, s: o.s, e: o.e });
export const sameKeep = (a: Keep, b: Keep) => a.id === b.id && a.date === b.date && a.s === b.s && a.e === b.e;

export const hasRoutine = (r: Routine | null | undefined) => Array.isArray(r) && r.length > 0;

/** 그날 정해 둔 창. 직접 정한 값이 없으면 set이 null */
function windowOn(home: HomeAvail, mode: Mode, date: DateStr): { set: AvailKind | null; why: DayInfo["why"]; start: number | null; end: number | null; keep: Keep[] } {
  const own = home.days.find((d) => d.mode === mode && d.date === date);
  const none = { start: null, end: null, keep: [] };
  if (own?.kind === "off" || (!own && home.offs.includes(date))) return { set: "off", why: "off", ...none };
  if (own) return { set: own.kind, why: null, start: own.kind === "all" ? 0 : own.start_min, end: own.kind === "all" ? DAY : own.end_min, keep: own.keep };
  if (!hasRoutine(home.routine[mode])) return { set: null, why: "unset", ...none };
  const t = routineByDay(home.routine[mode]!)[weekday(date)];
  return t ? { set: null, why: null, start: t.start, end: t.end, keep: [] } : { set: null, why: "week", ...none };
}

export function dayInfo(home: HomeAvail, events: EventRow[], mode: Mode, date: DateStr): DayInfo {
  const w = windowOn(home, mode, date);
  const base = { set: w.set, start: w.start, end: w.end, startOnly: !w.set && w.start !== null && !isActive(home.routine[mode]), free: [], cut: [], skip: [] };
  if (w.start === null || w.end === null) return { ...base, why: w.why, status: w.why === "unset" ? "unset" : "none" };
  const { start, end } = w as { start: number; end: number };
  const hit = occupiedOn(events, date).filter((o) => o.from < end && o.to > start);
  const cut = hit.filter((o) => isMeeting(o) || (home.applyEvents && !w.keep.some((k) => sameKeep(k, keepOf(o)))));
  const skip = hit.filter((o) => !cut.includes(o));
  const free = subtract([{ start, end }], cut);
  const why = cut.some((o) => isLock(o) && o.date === date) ? "lock" : free.length ? null : "full";
  return { ...base, free, cut, skip, why, status: !free.length ? "none" : cut.length || w.set === "time" ? "part" : "ok" };
}

export function subtract(list: { start: number; end: number }[], cut: Occupied[]) {
  let free = list;
  for (const c of cut)
    free = free.flatMap(({ start, end }) =>
      [
        { start, end: Math.min(end, c.from) },
        { start: Math.max(start, c.to), end },
      ].filter((s) => s.end > s.start),
    );
  // 겹치는 일정이 여럿이면 같은 조각이 두 번 나오지 않게
  return free.filter((s, i) => free.findIndex((x) => x.start === s.start && x.end === s.end) === i);
}

/** 그날 정한 시간의 끝. 예전 루틴은 플레이타임만큼 늘림 (서버 _home_day와 같음) */
export const windowEnd = (info: DayInfo, play: number) => (info.startOnly ? Math.min(info.end! + play, 2 * DAY) : info.end!);

/** 1500 → "다음 날 01:00", 1440 → "24:00" */
export const clock = (min: number) => (min > DAY ? `다음 날 ${hhmm(min)}` : min === DAY ? "24:00" : hhmm(min));
export const windowLabel = (start: number, end: number) => (start === 0 && end === DAY ? "하루 종일" : `${clock(start)}~${clock(end)}`);

export const STATUS_NAME: Record<DayStatus, string> = { ok: "가능", part: "일부 가능", none: "불가능", unset: "아직 안 정함" };

/** 비어 있는 시간 한 줄. 예전 루틴은 "시작할 수 있는 시간"이라 끝까지 비었으면 "19:00 이후" */
export function freeLabel(info: DayInfo): string {
  if (!info.free.length) return "";
  return info.free.map((f) => (info.startOnly && f.end === info.end && !(f.start === 0 && f.end === DAY) ? `${clock(f.start)} 이후` : windowLabel(f.start, f.end))).join(", ");
}

/** 여러 날의 지금 상태: "가능 2일, 불가능 1일" */
export function countStatus(home: HomeAvail, events: EventRow[], mode: Mode, days: DateStr[]): string {
  const n = new Map<DayStatus, number>();
  for (const d of days) {
    const s = dayInfo(home, events, mode, d).status;
    n.set(s, (n.get(s) ?? 0) + 1);
  }
  return [...n].map(([s, c]) => `${STATUS_NAME[s]} ${c}일`).join(", ");
}

/** 저장하기 전에 물어볼 일정: 고른 창과 겹치는 일정들 (개인 일정은 고르면 포함, 확정 모임은 늘 빠짐) */
export function overlaps(events: EventRow[], days: DateStr[], start: number, end: number): Occupied[] {
  const out: Occupied[] = [];
  for (const d of days)
    for (const o of occupiedOn(events, d)) {
      if (o.from >= end || o.to <= start) continue;
      if (!out.some((x) => sameKeep(keepOf(x), keepOf(o)))) out.push(o);
    }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.s - b.s);
}

/** 확정 모임이 하루를 다 쓰는 날(시간 미정으로 확정). 가능으로 바꿀 수 없음 */
export const lockOn = (events: EventRow[], date: DateStr): EventRow | null => events.find((e) => e.kind === "meeting" && e.all_day && e.date === date) ?? null;

/** 두 방식 모두 직접 불가능으로 정한 날 (내 일정 탭의 점선 꽃) */
export const offBoth = (home: HomeAvail, date: DateStr) =>
  (["online", "offline"] as const).every((m) => home.days.find((d) => d.mode === m && d.date === date)?.kind === "off" || (home.offs.includes(date) && !home.days.some((d) => d.mode === m && d.date === date)));

/** 방의 방식. 아직 정하지 않은 방은 온라인 값으로 계산 */
export const roomMode = (room: { meet_mode?: Mode | null }): Mode => room.meet_mode ?? "online";

/** 이 방에 홈 값으로 제출할 수 있는지: 그 방식의 평소 시간이 있거나, 조율 기간에 가능으로 정한 날이 있음 */
export function hasHome(home: HomeAvail, mode: Mode, from: DateStr, to: DateStr): boolean {
  return hasRoutine(home.routine[mode]) || home.days.some((d) => d.mode === mode && d.kind !== "off" && d.date >= from && d.date <= to);
}

