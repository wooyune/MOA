import { busyMap, SlotMap, type EventRow } from "./schedule";
import { addDays, dateLabel, DAY, diffDays, durationLabel, endLabel, hhmm, range, shortDate, today, nowMin, type DateStr } from "./time";

export type Profile = { id: string; nickname: string | null; tag: string | null; avatar_url: string | null; kakao_nickname?: string | null };

export type RoomRow = {
  allow_guests?: boolean;
  id: string;
  name: string;
  game: string;
  playtime_min: number;
  range_start: DateStr;
  range_end: DateStr;
  min_members: number | null;
  /** 총원(방장 포함). 예전 방은 null → 지금 멤버 수를 총원으로 봄 */
  capacity: number | null;
  host_id: string | null;
  invite_code: string;
  created_at: string;
  kept: boolean;
  deadline_notified_at: string | null;
  confirmed_date: DateStr | null;
  confirmed_start: number | null;
  confirmed_at?: string | null;
  ended_at: string | null;
  /** 연속 모임(회차). 방장이 지정한 방에만 있음 (0048) */
  series_id?: string | null;
  episode?: number | null;
  /** 확정한 채로 바꿨을 때 바로 앞 일정. start가 null이면 시간 미정이었음 (0048) */
  changed_from?: { date: DateStr; start: number | null } | null;
  /** 선호 시작 시간대(분). 끝이 1440을 넘으면 다음 날 새벽까지. 둘 다 null이면 상관없음 */
  pref_start: number | null;
  pref_end: number | null;
  /** false면 추천을 날짜만으로 보여줌. 시간 입력·시간표는 그대로. 확정된 방이면 시간 없이 날짜만 정한 모임 */
  use_time?: boolean;
  /** 진행 방식. null이면 아직 안 정한 방(온라인 값으로 계산) */
  meet_mode?: "online" | "offline" | null;
};

/** 추천을 날짜만으로 보는 방인지 (확정 뒤에는 시간 없이 확정했는지) */
export const isDateOnly = (room: Pick<RoomRow, "use_time">) => room.use_time === false;

/** 방 요약에 쓰는 "4시간". 시간 없이 확정한 모임만 "날짜만" */
export const playLabel = (room: Pick<RoomRow, "use_time" | "playtime_min" | "confirmed_date">) => (room.confirmed_date && isDateOnly(room) ? "날짜만" : durationLabel(room.playtime_min));

/** 모임 날짜(와 시간). 날짜만 맞추는 방은 날짜만 */
export function whenLabel(room: Pick<RoomRow, "use_time" | "playtime_min">, date: DateStr, start: number, { short = false, end = true } = {}) {
  const day = short ? shortDate(date) : dateLabel(date);
  if (isDateOnly(room)) return day;
  return `${day} ${hhmm(start)}${end ? ` ~ ${endLabel(start + room.playtime_min, { short: true })}` : ""}`;
}

export type MemberRow = {
  guest?: boolean;
  room_id: string;
  user_id: string;
  joined_at: string;
  submitted_at: string | null;
  prefilled: boolean;
  via_link: boolean;
  confirm_seen_at: string | null;
  join_prompt: boolean;
  /** 방을 처음 연 시각. null이면 "확인 전" */
  seen_at: string | null;
  /** 홈의 모임 가능일을 따라가는 응답이면 연결한 시각. null이면 홈이 바뀌어도 그대로 */
  linked_at?: string | null;
  /** 이 응답에 적용 중인 개인 일정 자동 반영 */
  apply_events?: boolean;
  /** 응답이 바뀔 때마다 1씩 오름. 다른 기기에서 먼저 바꿨는지 확인 */
  response_rev?: number;
  /** 마지막으로 응답 요청을 받은 때 */
  reminded_at?: string | null;
  profiles: Profile;
};

/** kind: free = 비는 시간, start = 플레이 시간이 모자라도 시작해도 된다고 직접 푼 칸 */
export type AvailRow = { id?: number; user_id: string; date: DateStr; start_min: number; end_min: number; kind?: "free" | "start" };
const isFree = (a: AvailRow) => (a.kind ?? "free") === "free";
/** 방 계산에 쓰는 안 되는 시간. day_offs = 이 응답에서 불가능인 날, unset = 아직 안 정한 날 */
export type BusyRow = { user_id: string; events: EventRow[]; day_offs: DateStr[]; unset?: DateStr[] };

export type DayStatus = "all" | "minus1" | "enough" | "low" | "none";
export type DayStat = { date: DateStr; best: number; start: number | null; status: DayStatus; n: number };
export type Candidate = { date: DateStr; start: number; status: "all" | "minus1"; missing: string[]; /** 불가능이 아니라 아직 안 정한 사람 */ unset: string[]; ok: string[] };

/** 방 만들기에서 고르는 선호 시작 시간대 */
export const PREF_OPTIONS: { key: string; label: string; desc: string; start: number | null; end: number | null }[] = [
  { key: "evening", label: "저녁", desc: "19~24시", start: 19 * 60, end: 24 * 60 },
  { key: "night", label: "밤", desc: "21~02시", start: 21 * 60, end: 26 * 60 },
  { key: "day", label: "낮", desc: "12~18시", start: 12 * 60, end: 18 * 60 },
  { key: "any", label: "상관없음", desc: "언제든", start: null, end: null },
];

export function prefLabel(room: Pick<RoomRow, "pref_start" | "pref_end">) {
  const o = PREF_OPTIONS.find((x) => x.start === room.pref_start && x.end === room.pref_end);
  if (o) return `${o.label}(${o.desc})`;
  if (room.pref_start === null || room.pref_end === null) return "상관없음";
  return `${hhmm(room.pref_start)}~${hhmm(room.pref_end % 1440)}`;
}

/** 후보로 볼 시작 시각(그날 0~1410분)을 선호 순서대로. 시간대가 없으면 이른 순 전부 */
export function prefStarts(room: Pick<RoomRow, "pref_start" | "pref_end" | "use_time">): number[] {
  if (isDateOnly(room)) return [0];
  if (room.pref_start === null || room.pref_end === null) return Array.from({ length: 48 }, (_, k) => k * 30);
  const out: number[] = [];
  for (let t = room.pref_start; t < room.pref_end; t += 30) out.push(t % 1440);
  return out;
}

export function memberName(p: Profile | null | undefined) {
  return p?.nickname ?? p?.kakao_nickname ?? "알 수 없음";
}

/** 미응답 여부는 RoomView에서 따로 확인 */
export function roomPhase(room: RoomRow): "status" | "confirmed" {
  return room.confirmed_date ? "confirmed" : "status";
}

/** 칸 지도 범위: 날짜 범위 + 자정 넘는 계산용 하루 */
export function roomDays(room: RoomRow) {
  return diffDays(room.range_start, room.range_end) + 2;
}

/** 내 일정이 있어도 넣기로 한 날의 줄(kind=start, 0~24시). 그날은 내 일정을 무시하고 이 방에 넣은 시간 그대로 봄 */
const ignoresBusy = (a: AvailRow) => !isFree(a) && a.start_min === 0 && a.end_min === DAY;

/** 한 사람의 저장된 줄만 칠한 칸 지도 */
export function rowsMap(room: RoomRow, rows: AvailRow[], kind: "free" | "start" = "free") {
  const m = new SlotMap(room.range_start, roomDays(room));
  for (const a of rows) if ((a.kind ?? "free") === kind) m.set(a.date, a.start_min, a.end_min, 1);
  return m;
}

/** 그날 0~24시가 모두 칠해져 있는지 (kind=start 지도면 내 일정을 무시하기로 한 날) */
export function isAllDayOk(start: SlotMap, date: DateStr) {
  const s = start.segmentsOn(date)[0];
  return !!s && s.start === 0 && s.end === DAY;
}

/**
 * 멤버별 "실제로 되는" 칸 = 가능한 시간 − 내 일정. 일정이 있어도 넣기로 한 날은 일정을 빼지 않음.
 * 추천을 날짜만으로 볼 때는 그날 비는 시간이 조금이라도 있으면 하루 전체를 되는 날로 봄.
 */
export function freeMaps(room: RoomRow, avail: AvailRow[], busy: BusyRow[]) {
  const days = roomDays(room);
  const maps = new Map<string, SlotMap>();
  const busyBy = new Map(busy.map((b) => [b.user_id, busyMap(room.range_start, days, b.events, b.day_offs)]));
  for (const a of avail) if (ignoresBusy(a)) busyBy.get(a.user_id)?.set(a.date, 0, DAY, 0);
  for (const a of avail) {
    if (!isFree(a)) continue;
    let m = maps.get(a.user_id);
    if (!m) maps.set(a.user_id, (m = new SlotMap(room.range_start, days)));
    m.set(a.date, a.start_min, a.end_min, 1);
  }
  if (isDateOnly(room)) for (const m of maps.values()) clearDawn(m);
  for (const [uid, m] of maps) {
    const b = busyBy.get(uid);
    if (b) for (let i = 0; i < m.bits.length; i++) if (b.bits[i]) m.bits[i] = 0;
  }
  if (!isDateOnly(room)) return maps;
  const out = new Map<string, SlotMap>();
  for (const [uid, free] of maps) {
    const m = new SlotMap(room.range_start, days);
    for (const date of range(room.range_start, room.range_end)) if (free.segmentsOn(date).length) m.set(date, 0, DAY, 1);
    out.set(uid, m);
  }
  return out;
}

/** 전날 밤에서 이어져 정오 전에 끝나는 새벽 시간. 전날 모임이 넘어온 것이라 "그날 되는 시간"이 아님. 없으면 0 */
export function dawnEnd(m: SlotMap, date: DateStr) {
  if (!m.get(m.index(date, 0) - 1)) return 0;
  const first = m.segmentsOn(date)[0];
  return first && first.start === 0 && first.end <= DAY / 2 ? first.end : 0;
}

/** 날짜만 볼 때: 루틴(+플레이 시간)이 자정을 넘어 다음 날도 되는 날로 보이지 않게 새벽을 뺌 */
function clearDawn(m: SlotMap) {
  const dawn = Array.from({ length: m.days }, (_, i) => addDays(m.base, i)).map((d) => [d, dawnEnd(m, d)] as const);
  for (const [d, end] of dawn) if (end) m.set(d, 0, end, 0);
}

/** 멤버별 "빗금을 풀어 시작해도 되는" 칸 */
export function startOkMaps(room: RoomRow, avail: AvailRow[]) {
  const maps = new Map<string, SlotMap>();
  for (const a of avail) {
    if (isFree(a) || ignoresBusy(a)) continue;
    let m = maps.get(a.user_id);
    if (!m) maps.set(a.user_id, (m = new SlotMap(room.range_start, roomDays(room))));
    m.set(a.date, a.start_min, a.end_min, 1);
  }
  return maps;
}

/** i 칸에서 시작할 수 있나: 플레이 시간만큼 이어서 비었거나, 비어 있고 직접 풀어 둔 칸 */
export const canStart = (free: SlotMap | undefined, ok: SlotMap | undefined, i: number, len: number) =>
  !!free && (free.run(i, len) || (!!free.bits[i] && !!ok?.bits[i]));

/** 추천 후보 수: 전원 가능 / 1명만 안 됨 */
export const MAX_ALL = 3;
export const MAX_MINUS1 = 2;

export type RoomCalc = ReturnType<typeof computeRoom>;

/** 총원: 정해 둔 값, 없으면(예전 방) 지금 멤버 수 */
export const roomTotal = (room: Pick<RoomRow, "capacity">, memberCount: number) => room.capacity ?? memberCount;

/** 루틴이 있는 방장은 생성할 때 제출되고, 나머지는 방에서 직접 제출 */
export const isRegistered = (m: Pick<MemberRow, "submitted_at">) => !!m.submitted_at;

/** 목록·상세·설정이 같이 쓰는 인원 문구. 참여 = 들어온 사람/정원, 응답 = 낸 사람/들어온 사람 (빈자리는 응답 대기로 세지 않음) */
export const peopleText = (joined: number, answered: number, total: number) => (joined ? `참여 ${joined}/${total}명 · 응답 ${answered}/${joined}명` : "아직 참여한 사람이 없어요");

/** 응답 전인 사람과 빈자리를 나눠 셈 */
export const waitingOf = (joined: number, answered: number, total: number) => ({ answer: Math.max(0, joined - answered), seats: Math.max(0, total - joined) });

/** 들어와 있는 사람이 모두 등록함(둘 이상): 총원이 덜 차도 이때부터 방장이 추천 일정으로 확정할 수 있음 */
export const roomReady = (members: Pick<MemberRow, "submitted_at">[]) => members.length >= 2 && members.every(isRegistered);

/** 총원이 다 들어와 모두 등록함 */
export function roomComplete(room: Pick<RoomRow, "capacity">, members: Pick<MemberRow, "submitted_at">[]) {
  return roomReady(members) && members.length >= roomTotal(room, members.length);
}

export function computeRoom(room: RoomRow, members: MemberRow[], avail: AvailRow[], busy: BusyRow[]) {
  // 등록한 사람만 계산에 넣음 (루틴·내 일정으로 채워짐). 등록 전인 사람은 아직 모름
  const submitted = members.filter(isRegistered).map((m) => m.user_id);
  const maps = freeMaps(room, avail, busy);
  const oks = startOkMaps(room, avail);
  const n = submitted.length;
  const total = roomTotal(room, members.length);
  /** 총원이 다 들어와 모두 등록함. 그 전에는 "지금 등록한 사람 기준" 임시 후보 */
  const complete = roomComplete(room, members);
  /** 총원이 덜 차도 확정할 수 있음 */
  const ready = roomReady(members);
  const need = room.min_members ?? total;
  const dateOnly = isDateOnly(room);
  const len = dateOnly ? 1 : room.playtime_min / 30;
  const t = today();
  const now = nowMin();
  const order = prefStarts(room);

  /** 그날 시작 시각별로 되는 사람 */
  const startsOn = (date: DateStr) => {
    const base = diffDays(room.range_start, date) * 48;
    return Array.from({ length: 48 }, (_, k) => {
      const ok = submitted.filter((u) => canStart(maps.get(u), oks.get(u), base + k, len));
      return { start: k * 30, ok };
    });
  };

  const stats = new Map<DateStr, DayStat>();
  for (const date of range(room.range_start, room.range_end)) {
    const starts = startsOn(date);
    let best = 0;
    let start: number | null = null;
    // 선호 시간대 안에서, 되는 사람이 가장 많은 시각(같으면 선호 순서가 앞선 것)
    for (const st of order) {
      if (!dateOnly && date === t && st < now) continue; // 오늘 지난 시각은 빼기
      const c = starts[st / 30].ok.length;
      if (c > best) {
        best = c;
        start = st;
      }
    }
    let status: DayStatus = "none";
    if (n > 0 && best > 0) {
      if (best === n) status = "all";
      else if (best === n - 1 && n >= 2) status = "minus1";
      else if (best >= need) status = "enough";
      else status = "low";
    }
    stats.set(date, { date, best, start, status, n });
  }

  const names = new Map(members.map((m) => [m.user_id, memberName(m.profiles)]));
  const okAt = (s: DayStat) => startsOn(s.date)[s.start! / 30].ok;
  const unsetBy = new Map(busy.map((b) => [b.user_id, new Set(b.unset ?? [])]));
  /** 그날을 아직 안 정한 사람 (불가능과 나눠 보여줌) */
  const isUnset = (u: string, date: DateStr) => !!unsetBy.get(u)?.has(date);
  const candidates: Candidate[] = [];
  const future = [...stats.values()].filter((s) => s.date >= t && s.start !== null);
  // 전원 가능한 날 3개, 1명만 안 되는 날 2개까지. 각각 가까운 날짜순
  for (const s of future.filter((x) => x.status === "all").slice(0, MAX_ALL)) candidates.push({ date: s.date, start: s.start!, status: "all", missing: [], unset: [], ok: okAt(s) });
  for (const s of future.filter((x) => x.status === "minus1").slice(0, MAX_MINUS1)) {
    const ok = okAt(s);
    candidates.push({ date: s.date, start: s.start!, status: "minus1", missing: submitted.filter((u) => !ok.includes(u) && !isUnset(u, s.date)).map((u) => names.get(u)!), unset: submitted.filter((u) => !ok.includes(u) && isUnset(u, s.date)).map((u) => names.get(u)!), ok });
  }

  /** 아직 가능 시간을 제출하지 않은 사람 */
  const unseen = members.filter((m) => !isRegistered(m)).map((m) => memberName(m.profiles));

  return { maps, stats, candidates, startsOn, submitted, n, total, complete, ready, need, names, unseen, isUnset };
}

/** 날짜 창: 플레이타임 이상 이어지는 시간대와 인원 */
export function windowsOn(calc: RoomCalc, date: DateStr, playtime: number) {
  const starts = calc.startsOn(date);
  const out: { start: number; end: number; ok: string[] }[] = [];
  for (const s of starts) {
    if (s.ok.length === 0) continue;
    const last = out[out.length - 1];
    const key = s.ok.join();
    if (last && last.ok.join() === key && last.end - playtime + 30 === s.start) last.end = s.start + playtime;
    else out.push({ start: s.start, end: s.start + playtime, ok: s.ok });
  }
  return out.sort((a, b) => b.ok.length - a.ok.length || a.start - b.start).slice(0, 4);
}

/** 확정된 모임이 끝났는지 (시작 + 플레이타임) */
export function meetingStart(date: DateStr, start: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d, 0, start);
}

export function inviteUrl(code: string) {
  return `${window.location.origin}/invite/${code}`;
}

export const nextDay = (d: DateStr) => addDays(d, 1);

/**
 * 그날 "게임을 시작할 수 있는" 시각 범위. 시작 뒤로 플레이 시간만큼 계속 비어 있어야 시작 가능.
 * 예: 13~17시 일정, 플레이 3시간 → [00:00~10:00], [17:00~21:00] (자정 넘어 이어지면 그 뒤까지)
 * to 는 마지막으로 시작할 수 있는 시각입니다.
 */
export function startRanges(map: SlotMap, date: DateStr, playtime: number, ok?: SlotMap): { from: number; to: number }[] {
  const base = map.index(date, 0);
  const len = Math.max(1, playtime / 30);
  const out: { from: number; to: number }[] = [];
  if (base < 0) return out;
  for (let k = 0; k < 48; k++) {
    if (!canStart(map, ok, base + k, len)) continue;
    const last = out[out.length - 1];
    if (last && last.to === k * 30 - 30) last.to = k * 30;
    else out.push({ from: k * 30, to: k * 30 });
  }
  return out;
}

/** "00:00~10:00 시작" / "10:00 시작" */
export function startRangeLabel(r: { from: number; to: number }) {
  return r.from === r.to ? `${hhmm(r.from)} 시작` : `${hhmm(r.from)}~${hhmm(r.to)} 시작`;
}
