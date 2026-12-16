import { busyMap, SlotMap, type EventRow } from "./schedule";
import { addDays, diffDays, hhmm, range, today, nowMin, type DateStr } from "./time";

export type Profile = { id: string; nickname: string | null; tag: string | null; avatar_url: string | null; kakao_nickname?: string | null };

export type RoomRow = {
  id: string;
  name: string;
  game: string;
  playtime_min: number;
  range_start: DateStr;
  range_end: DateStr;
  min_members: number | null;
  host_id: string | null;
  invite_code: string;
  created_at: string;
  kept: boolean;
  deadline_notified_at: string | null;
  confirmed_date: DateStr | null;
  confirmed_start: number | null;
  ended_at: string | null;
};

export type MemberRow = {
  room_id: string;
  user_id: string;
  joined_at: string;
  submitted_at: string | null;
  prefilled: boolean;
  via_link: boolean;
  confirm_seen_at: string | null;
  join_prompt: boolean;
  profiles: Profile;
};

export type AvailRow = { id?: number; user_id: string; date: DateStr; start_min: number; end_min: number };
export type BusyRow = { user_id: string; events: EventRow[]; day_offs: DateStr[] };

export type DayStatus = "all" | "minus1" | "enough" | "low" | "none";
export type DayStat = { date: DateStr; best: number; start: number | null; status: DayStatus; n: number };
export type Candidate = { date: DateStr; start: number; status: "all" | "minus1"; missing: string[] };

export function memberName(p: Profile | null | undefined) {
  return p?.nickname ?? p?.kakao_nickname ?? "알 수 없음";
}

export function roomPhase(room: RoomRow, me: MemberRow | undefined): "input" | "status" | "confirmed" {
  if (room.confirmed_date) return "confirmed";
  return me?.submitted_at ? "status" : "input";
}

/** 칸 지도 범위: 날짜 범위 + 자정 넘는 계산용 하루 */
export function roomDays(room: RoomRow) {
  return diffDays(room.range_start, room.range_end) + 2;
}

/** 멤버별 "실제로 되는" 칸 = 가능한 시간 − 내 일정 */
export function freeMaps(room: RoomRow, avail: AvailRow[], busy: BusyRow[]) {
  const days = roomDays(room);
  const maps = new Map<string, SlotMap>();
  const busyBy = new Map(busy.map((b) => [b.user_id, busyMap(room.range_start, days, b.events, b.day_offs)]));
  for (const a of avail) {
    let m = maps.get(a.user_id);
    if (!m) maps.set(a.user_id, (m = new SlotMap(room.range_start, days)));
    m.set(a.date, a.start_min, a.end_min, 1);
  }
  for (const [uid, m] of maps) {
    const b = busyBy.get(uid);
    if (b) for (let i = 0; i < m.bits.length; i++) if (b.bits[i]) m.bits[i] = 0;
  }
  return maps;
}

export type RoomCalc = ReturnType<typeof computeRoom>;

export function computeRoom(room: RoomRow, members: MemberRow[], avail: AvailRow[], busy: BusyRow[]) {
  const submitted = members.filter((m) => m.submitted_at).map((m) => m.user_id);
  const maps = freeMaps(room, avail, busy);
  const n = submitted.length;
  const need = room.min_members ?? n;
  const len = room.playtime_min / 30;
  const t = today();
  const now = nowMin();

  /** 그날 시작 시각별로 되는 사람 */
  const startsOn = (date: DateStr) => {
    const base = diffDays(room.range_start, date) * 48;
    return Array.from({ length: 48 }, (_, k) => {
      const ok = submitted.filter((u) => maps.get(u)?.run(base + k, len));
      return { start: k * 30, ok };
    });
  };

  const stats = new Map<DateStr, DayStat>();
  for (const date of range(room.range_start, room.range_end)) {
    let best = 0;
    let start: number | null = null;
    for (const s of startsOn(date)) {
      if (date === t && s.start < now) continue; // 오늘 지난 시각은 빼기
      if (s.ok.length > best) {
        best = s.ok.length;
        start = s.start;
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
  const candidates: Candidate[] = [];
  const future = [...stats.values()].filter((s) => s.date >= t && s.start !== null);
  for (const s of future) if (candidates.length < 5 && s.status === "all") candidates.push({ date: s.date, start: s.start!, status: "all", missing: [] });
  for (const s of future) {
    if (candidates.length >= 5) break;
    if (s.status !== "minus1") continue;
    const ok = startsOn(s.date).find((x) => x.start === s.start)!.ok;
    candidates.push({ date: s.date, start: s.start!, status: "minus1", missing: submitted.filter((u) => !ok.includes(u)).map((u) => names.get(u)!) });
  }
  candidates.sort((a, b) => (a.status === b.status ? a.date.localeCompare(b.date) : a.status === "all" ? -1 : 1));

  return { maps, stats, candidates, startsOn, submitted, n, need, names };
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
export function startRanges(map: SlotMap, date: DateStr, playtime: number): { from: number; to: number }[] {
  const base = map.index(date, 0);
  const len = Math.max(1, playtime / 30);
  const out: { from: number; to: number }[] = [];
  if (base < 0) return out;
  for (let k = 0; k < 48; k++) {
    if (!map.run(base + k, len)) continue;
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
