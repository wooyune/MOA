import { dayInfo, isMeeting, keepOf, lockOn, overlaps, sameKeep, subtract, windowEnd, windowLabel, type DayStatus, type HomeAvail, type Keep, type Mode } from "./avail";
import { dawnEnd, isAllDayOk, prefStarts, rowsMap, type AvailRow, type BusyRow, type RoomCalc, type RoomRow } from "./room";
import { occupiedOn, SlotMap, type EventRow, type Occupied } from "./schedule";
import { addDays, DAY, diffDays, durationLabel, hhmm, nowMin, range, today, type DateStr } from "./time";

// [내 응답 수정]: 저장된 응답 위에 아직 저장하지 않은 변경(Draft)을 겹쳐 날짜별 상태를 계산합니다.
// 저장은 바꾼 날만 보냅니다(회원은 save_room_response, 게스트는 칸 전체).

export type Win = { start: number; end: number };
export type EditKind = "all" | "time" | "off" | "base";
export type DayEdit = { kind: EditKind; time: Win | null; keep: Keep[] };
export type Draft = Record<DateStr, DayEdit>;

export type DayView = {
  status: DayStatus;
  /** 이 모임에서 직접 정한 값 */
  set: "all" | "time" | "off" | null;
  /** 직접 정한 창 */
  win: Win | null;
  free: Win[];
  /** 겹쳐서 빠진 내 일정 */
  cut: Occupied[];
  /** 이 모임에서 직접 고친 날 (홈을 바꿔도 그대로) */
  own: boolean;
  /** 시간 미정 확정 모임이 하루를 다 쓰는 날 */
  lock: EventRow | null;
};

export type DaysSource = {
  room: RoomRow;
  me: string;
  avail: AvailRow[];
  /** 이 방에서 빠지는 내 일정 */
  busy: BusyRow | undefined;
  events: EventRow[];
  days: { date: DateStr; pinned: boolean; state: "open" | "off" | "unset"; keep: Keep[] }[];
  submitted: boolean;
  guest: boolean;
  /** 새로 고치는 날에 적용되는 개인 일정 자동 반영 */
  applyEvents: boolean;
  mode: Mode;
  home: HomeAvail | null;
};

const isWhole = (w: Win) => w.start === 0 && w.end >= DAY;
const free = (a: AvailRow) => (a.kind ?? "free") === "free";

/** 저장된 그날의 가능 시간. 자정에서 나뉜 새벽 줄은 전날에 이어 붙이고 그날 것으로 세지 않음 */
export function storedWindows(rows: AvailRow[], date: DateStr): Win[] {
  const on = (d: DateStr) => {
    const out: Win[] = [];
    for (const r of rows.filter((a) => free(a) && a.date === d).sort((a, b) => a.start_min - b.start_min)) {
      const last = out[out.length - 1];
      if (last && r.start_min <= last.end) last.end = Math.max(last.end, r.end_min);
      else out.push({ start: r.start_min, end: r.end_min });
    }
    return out;
  };
  const isDawn = (w: Win | undefined, prev: Win[]) => !!w && w.start === 0 && w.end <= DAY / 2 && prev.some((p) => p.end === DAY);
  let own = on(date);
  if (isDawn(own[0], on(addDays(date, -1)))) own = own.slice(1);
  const last = own[own.length - 1];
  const next = on(addDays(date, 1))[0];
  if (last?.end === DAY && isDawn(next, own)) last.end = DAY + next.end;
  return own;
}

function build(wins: Win[], hits: Occupied[], set: DayView["set"], own: boolean): DayView {
  const cut = hits.filter((o) => wins.some((w) => o.from < w.end && o.to > w.start));
  const left = subtract(wins, cut);
  return { status: !left.length ? "none" : cut.length || set === "time" ? "part" : "ok", set, win: set === "all" || set === "time" ? (wins[0] ?? null) : null, free: left, cut, own, lock: null };
}
const blank = (status: DayStatus, set: DayView["set"], own: boolean): DayView => ({ status, set, win: null, free: [], cut: [], own, lock: null });

/** 홈의 모임 가능일로 본 그날. 서버 _home_day와 같음 */
function homeView(s: DaysSource, date: DateStr): DayView {
  if (!s.home) return blank("unset", null, false);
  const info = dayInfo(s.home, [], s.mode, date);
  if (info.start === null || info.end === null) return blank(info.status, null, false);
  const end = windowEnd(info, s.room.playtime_min);
  const keep = s.home.days.find((d) => d.mode === s.mode && d.date === date)?.keep ?? [];
  const v = build([{ start: info.start, end }], hitsOf(s, date, s.home.applyEvents, keep), info.set === "time" ? "time" : null, false);
  return { ...v, set: null, win: null };
}

const hitsOf = (s: DaysSource, date: DateStr, apply: boolean, keep: Keep[]) => occupiedOn(s.events, date).filter((o) => isMeeting(o) || (apply && !keep.some((k) => sameKeep(k, keepOf(o)))));

export function dayView(s: DaysSource, draft: Draft, date: DateStr): DayView {
  const lock = s.guest ? null : lockOn(s.events, date);
  const v = open(s, draft[date], date);
  return lock ? { ...v, status: "none", free: [], cut: [], lock } : v;
}

function open(s: DaysSource, edit: DayEdit | undefined, date: DateStr): DayView {
  if (edit) {
    if (edit.kind === "base") return s.guest ? blank("unset", null, false) : homeView(s, date);
    if (edit.kind === "off") return blank("none", "off", true);
    return build([edit.time ?? { start: 0, end: DAY }], s.guest ? [] : hitsOf(s, date, s.applyEvents, edit.keep), edit.kind, true);
  }
  if (s.guest) {
    const wins = storedWindows(s.avail, date);
    if (!wins.length) return blank(s.submitted ? "none" : "unset", null, false);
    const whole = wins.length === 1 && isWhole(wins[0]);
    return build(whole ? [{ start: 0, end: DAY }] : wins, [], whole ? "all" : "time", true);
  }
  if (!s.submitted) return homeView(s, date);
  const row = s.days.find((d) => d.date === date);
  const own = !!row?.pinned;
  if (row?.state === "unset") return blank("unset", null, own);
  if (row?.state === "off") return blank("none", own ? "off" : null, own);
  let wins = storedWindows(s.avail, date);
  const whole = own && wins.length > 0 && isWhole(wins[0]);
  if (whole) wins = [{ start: 0, end: DAY }];
  // 예전에 "일정이 있어도 됨"으로 고친 날은 일정을 보지 않음 (lib/room.ts와 같음)
  const ignore = isAllDayOk(rowsMap(s.room, s.avail, "start"), date);
  const hits = ignore ? [] : occupiedOn(s.busy?.events ?? [], date).map((o) => ({ ...o, event: s.events.find((e) => e.id === o.event.id) ?? o.event }));
  return build(wins, hits, !own || !wins.length ? null : whole ? "all" : "time", own);
}

/** 오늘부터 조율 기간 끝까지 */
export const roomSpan = (room: Pick<RoomRow, "range_start" | "range_end">) => {
  const from = room.range_start > today() ? room.range_start : today();
  return from > room.range_end ? [] : range(from, room.range_end);
};

export function countDays(view: (d: DateStr) => DayView, days: DateStr[]) {
  const n: Record<DayStatus, number> = { ok: 0, part: 0, none: 0, unset: 0 };
  for (const d of days) n[view(d).status]++;
  return n;
}

/** 저장할 필요가 없는 변경은 빼기: 이미 홈을 따르는 날의 [홈 기준], 처음 응답할 때의 [홈 기준] */
export function trimDraft(s: DaysSource, linked: boolean, draft: Draft): Draft {
  return Object.fromEntries(
    Object.entries(draft).filter(([d, e]) => {
      if (e.kind !== "base") return true;
      if (s.guest) return storedWindows(s.avail, d).length > 0;
      return s.submitted && (!linked || !!s.days.find((x) => x.date === d)?.pinned);
    }),
  );
}

/** 저장할 변경 가운데 홈의 모임 가능일과 달라지는 날. 홈에도 넣을지 물을 때 씀 */
export function homeDiff(s: DaysSource, draft: Draft): Draft {
  if (s.guest || !s.home) return {};
  return Object.fromEntries(
    Object.entries(draft).filter(([d, e]) => {
      if (e.kind === "base") return false;
      const [a, b] = [homeView(s, d), dayView(s, draft, d)];
      return a.status !== b.status || JSON.stringify(a.free) !== JSON.stringify(b.free);
    }),
  );
}

/** 그날 시간이 어디서 왔는지 한 줄 */
export function sourceText(s: DaysSource, linked: boolean, draft: Draft, date: DateStr): string {
  const e = draft[date];
  const v = dayView(s, draft, date);
  if (v.lock || v.status === "unset") return "";
  if (e && e.kind !== "base") return "이 모임에서만 바꾼 값이에요. 아직 저장 전이에요";
  if (v.own) return s.guest ? "" : "이 모임에서 직접 고친 날이에요";
  if (s.guest || !s.home || (s.submitted && !linked && !e)) return s.submitted && !s.guest ? "예전에 낸 응답 그대로예요" : "";
  const info = dayInfo(s.home, [], s.mode, date);
  if (info.set || info.start === null || info.end === null) return "홈 모임 가능일에서 정한 그대로예요";
  if (!info.startOnly) return `평소 플레이 가능 시간(${windowLabel(info.start, info.end)}) 그대로예요`;
  return `예전에 저장한 시작 가능 시간(${windowLabel(info.start, info.end)})에 플레이타임 ${durationLabel(s.room.playtime_min)}을 더했어요`;
}

/** save_room_response에 보낼 값: 같은 내용끼리 묶음 */
export function draftItems(draft: Draft) {
  const out = new Map<string, { days: DateStr[]; kind: EditKind; start?: number; end?: number; keep: Keep[] }>();
  for (const [d, e] of Object.entries(draft).sort(([a], [b]) => a.localeCompare(b))) {
    const key = JSON.stringify([e.kind, e.time, e.keep]);
    const it = out.get(key);
    if (it) it.days.push(d);
    else out.set(key, { days: [d], kind: e.kind, ...(e.kind === "time" && e.time ? { start: e.time.start, end: e.time.end } : {}), keep: e.kind === "all" || e.kind === "time" ? e.keep : [] });
  }
  return [...out.values()];
}

/** 게스트: 날짜마다의 창에 변경을 반영해 칸 전체를 다시 그림. 하루 종일은 그날 늦게 시작해도 되게 플레이타임만큼 이어 둠 */
export function guestMap(s: DaysSource, draft: Draft): SlotMap {
  const m = new SlotMap(s.room.range_start, diffDays(s.room.range_start, s.room.range_end) + 2);
  for (const d of range(s.room.range_start, s.room.range_end)) {
    const e = draft[d];
    const wins = !e ? storedWindows(s.avail, d) : e.kind === "all" ? [{ start: 0, end: DAY }] : e.kind === "time" && e.time ? [e.time] : [];
    for (const w of wins) m.set(d, w.start, e?.kind === "all" ? Math.max(DAY, DAY - 30 + s.room.playtime_min) : w.end, 1);
  }
  return m;
}

/** 저장 전에 물어볼 내 일정. 자동 반영을 껐거나 개인 일정이 없으면 묻지 않음 */
export function askHits(s: DaysSource, days: DateStr[], time: Win | null): Occupied[] {
  if (s.guest || !s.applyEvents) return [];
  const list = overlaps(s.events, days, time?.start ?? 0, time?.end ?? DAY);
  return list.some((o) => !isMeeting(o)) ? list : [];
}

/** 이 시간에 언제 시작할 수 있는지. 플레이타임보다 짧은 조각은 빠짐 */
export const fitStarts = (wins: Win[], play: number) => wins.filter((w) => w.end - w.start >= play).map((w) => ({ from: w.start, to: Math.min(w.end - play, DAY - 30) }));

/** 멤버 한 명이 그날 되는 시간 띠(자정을 넘으면 1440보다 큼). 전날 밤에서 이어진 새벽은 그날 것으로 세지 않음(withDawn이면 셈: 시간별 추천은 새벽 시작도 쳐서) */
export function barsOn(map: SlotMap | undefined, date: DateStr, withDawn = false): Win[] {
  if (!map) return [];
  const dawn = !withDawn && dawnEnd(map, date);
  const out = map.segmentsOn(date).filter((w) => !(dawn && w.start === 0));
  const last = out[out.length - 1];
  if (last?.end === DAY) last.end += dawnEnd(map, addDays(date, 1));
  return out;
}

/** 이어진 시작 시각을 묶어 "20:00~21:00 사이에 시작", 하나면 "20:00 시작" */
export function startText(starts: number[]) {
  const g: Win[] = [];
  for (const s of [...starts].sort((a, b) => a - b)) {
    const last = g[g.length - 1];
    if (last && last.end === s - 30) last.end = s;
    else g.push({ start: s, end: s });
  }
  if (!g.length) return "";
  return `${g.slice(0, 2).map((w) => (w.start === w.end ? hhmm(w.start) : `${hhmm(w.start)}~${hhmm(w.end)}`)).join(", ")}${g.length === 1 && g[0].start === g[0].end ? " 시작" : " 사이에 시작"}`;
}

/** 그날 가장 많이 모이는 시작 시각들 (선호 시간대 안, 되는 사람이 추천과 같은 것만) */
export function bestStarts(calc: RoomCalc, room: RoomRow, date: DateStr): number[] {
  const best = calc.stats.get(date)?.start;
  if (best === null || best === undefined) return [];
  const all = calc.startsOn(date);
  const key = all[best / 30].ok.join();
  return prefStarts({ ...room, use_time: true }).filter((t) => all[t / 30].ok.join() === key && !(date === today() && t < nowMin()));
}

/** 함께 되는 시간 한 칸과 그때 되는 사람들 */
export type Overlap = { start: number; end: number; ids: string[] };

/** 가장 많은 사람이 겹치는 시간들, 긴 것부터. 되는 사람이 바뀌면 나눔. 두 명이 안 되면 없음 */
export function mostOverlap(rows: { id: string; bars: { start: number; end: number }[] }[]): Overlap[] {
  const cuts = [...new Set(rows.flatMap((r) => r.bars.flatMap((w) => [w.start, w.end])))].sort((a, b) => a - b);
  const out: Overlap[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [start, end] = [cuts[i], cuts[i + 1]];
    const ids = rows.filter((r) => r.bars.some((w) => w.start <= start && w.end >= end)).map((r) => r.id);
    const last = out[out.length - 1];
    if (last?.end === start && last.ids.join() === ids.join()) last.end = end;
    else out.push({ start, end, ids });
  }
  const most = Math.max(0, ...out.map((o) => o.ids.length));
  if (most < 2) return [];
  return out.filter((o) => o.ids.length === most).sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
}
