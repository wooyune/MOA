import type { RoomLink } from "./links";
import type { Options } from "./records/roomDraft";
import type { Group } from "./records/social";
import type { Person } from "./records/types";
import { isDateOnly, memberName, PREF_OPTIONS, roomComplete, type MemberRow, type RoomRow } from "./room";
import { DAY, dateLabel, endLabel, hhmm, type DateStr } from "./time";

// ───────────────────────── 확정 안내 (홈) ─────────────────────────
/** [나중에]를 누르면 이만큼 뒤에 다시 보임 */
export const CONFIRM_LATER_DAYS = 3;
/** 방 id → 다시 보일 날 */
export type LaterMap = Record<string, DateStr>;
/** 방장이 확정할 차례인 방: 정원이 차고 모두 응답함("후보가 나왔어요" 알림과 같은 때), 날짜 범위가 남아 있음. 오래 기다린 방 먼저 */
export function toConfirm<T extends Pick<RoomRow, "id" | "capacity" | "range_end" | "created_at"> & { answers: Pick<MemberRow, "submitted_at">[] }>(rooms: T[], later: LaterMap, t: DateStr) {
  return rooms
    .filter((r) => roomComplete(r, r.answers) && r.range_end >= t && !(later[r.id] > t))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((r) => ({ ...r, people: r.answers.length }));
}

// ───────────────────────── 재조율 요청 ─────────────────────────
export type RecheckStatus = "pending" | "yes" | "other" | "no" | "closed";
/** 이미 응답한 사람에게 "이때 되는지" 다시 묻는 요청. 날짜만 맞추는 방은 0분부터 1440분 */
export type Recheck = { id: string; user_id: string | null; guest_id: string | null; date: DateStr; start_min: number; playtime_min: number; status: RecheckStatus; created_at: string };

export const RECHECK_NAME: Record<RecheckStatus, string> = { pending: "답을 기다려요", yes: "된다고 했어요", other: "다른 시간을 냈어요", no: "어렵다고 했어요", closed: "취소했어요" };
export const askedId = (r: Recheck) => r.user_id ?? r.guest_id ?? "";
/** "1월 3일 (토) 19:00~23:00", 날짜만 맞추는 방은 날짜만 */
export const recheckWhen = (r: Pick<Recheck, "date" | "start_min" | "playtime_min">) =>
  `${dateLabel(r.date)}${r.playtime_min >= 1440 ? "" : ` ${hhmm(r.start_min)}~${endLabel(r.start_min + r.playtime_min)}`}`;
/** 답할 수 있는 마지막 때: 시작 시간, 날짜만 맞추는 방은 그날이 끝날 때. 기기 시간대와 상관없이 한국 시간. 서버(0048 _recheck_due)와 같음 */
export const recheckDue = (r: Pick<Recheck, "date" | "start_min" | "playtime_min">) => Date.parse(`${r.date}T00:00:00+09:00`) + (r.playtime_min >= DAY ? DAY : r.start_min) * 60000;
/** 답 없이 시간이 지난 요청 */
export const isExpired = (r: Recheck, now = Date.now()) => r.status === "pending" && recheckDue(r) <= now;
/** 아직 답할 수 있는 요청 */
export const isOpen = (r: Recheck, now = Date.now()) => r.status === "pending" && recheckDue(r) > now;
export const recheckName = (r: Recheck) => (isExpired(r) ? "답 없이 시간이 지났어요" : RECHECK_NAME[r.status]);

/** 그날 그 시각에 새로 물어볼 수 있는 사람. 서버(send_recheck)와 같은 규칙이고 하루 세 번 제한은 서버가 봄 */
export function askable(room: Pick<RoomRow, "host_id">, members: MemberRow[], asked: Recheck[], date: DateStr, start: number, cant: string[]) {
  return members.filter(
    (m) =>
      m.user_id !== room.host_id &&
      m.submitted_at &&
      cant.includes(m.user_id) &&
      !asked.some((r) => askedId(r) === m.user_id && (isOpen(r) || (r.status !== "closed" && r.date === date && r.start_min === start))),
  );
}

// ───────────────────────── 모임 안내 ─────────────────────────
export type RoomInfo = { place: string | null; /** 보이는 순서대로 최대 5개 */ links: RoomLink[]; cost: string | null; bring: string | null; notice: string | null };
export const INFO_MAX = { place: 60, cost: 40, bring: 200, notice: 500 } as const;
export const EMPTY_INFO: RoomInfo = { place: null, links: [], cost: null, bring: null, notice: null };
export const hasInfo = (i: RoomInfo | null | undefined) => !!i && (i.links.length > 0 || hasNote(i));
/** 링크 말고 적은 것이 있는지 */
export const hasNote = (i: RoomInfo | null | undefined) => !!i && !!(i.place || i.cost || i.bring || i.notice);

// ───────────────────────── 회차 ─────────────────────────
export type Episode = Pick<RoomRow, "id" | "name" | "episode" | "confirmed_date" | "ended_at" | "host_id">;
export const episodeStatus = (e: Pick<Episode, "confirmed_date" | "ended_at">) => (e.ended_at ? "완료" : e.confirmed_date ? "확정" : "조율 중");

// ───────────────────────── 다음 모임 · 그룹 ─────────────────────────
/** 새 방에 가져올 설정. 날짜 범위·링크·공지는 가져오지 않음 */
export function copyOptions(room: RoomRow, joined: number, info: RoomInfo | null): Options {
  return {
    name: room.name === room.game ? "" : room.name,
    time: !isDateOnly(room),
    mode: room.meet_mode,
    play: room.playtime_min,
    capacity: room.capacity ?? Math.max(2, joined),
    min: room.min_members,
    pref: PREF_OPTIONS.find((p) => p.start === room.pref_start && p.end === room.pref_end)?.key,
    info: info && (info.place || info.cost || info.bring) ? { place: info.place, cost: info.cost, bring: info.bring } : undefined,
  };
}
/** 방의 멤버 → 그룹 사람들. 게스트는 계정이 없어 이름만 넣음 */
export const groupPeople = (members: MemberRow[], me: string, id = () => crypto.randomUUID()): Person[] =>
  members.filter((m) => m.user_id !== me).map((m) => ({ id: m.guest ? `local:${id()}` : m.user_id, name: memberName(m.profiles).slice(0, 40), role: null }));

export const accounts = (g: Pick<Group, "people">) => g.people.map((p) => p.id).filter((id) => !id.startsWith("local:"));
/** 회원인 그룹 사람이 모두 있던 방. 이름만 넣은 사람은 따지지 않음 */
export function groupRooms<T extends { room_members: Pick<MemberRow, "user_id">[] }>(g: Pick<Group, "people">, rooms: T[]): T[] {
  const ids = accounts(g);
  return ids.length ? rooms.filter((r) => ids.every((id) => r.room_members.some((m) => m.user_id === id))) : [];
}
/** 끝난 모임에서 두 번 넘게 같은 회원끼리 모인 조합 (나 말고 둘 이상). 많이 모인 순 */
export function roomTeams<T extends { room_members: Pick<MemberRow, "user_id" | "guest">[] }>(rooms: T[], me: string) {
  const map = new Map<string, { room: T; n: number }>();
  for (const room of rooms) {
    const ids = room.room_members.filter((m) => !m.guest && m.user_id !== me).map((m) => m.user_id).sort();
    if (ids.length < 2) continue;
    const had = map.get(ids.join());
    map.set(ids.join(), { room, n: (had?.n ?? 0) + 1 });
  }
  return [...map.values()].filter((x) => x.n >= 2).sort((a, b) => b.n - a.n);
}
/** 같은 사람들로 이미 저장한 그룹 */
export const sameGroup = (groups: Group[], people: Person[]) => {
  const key = (g: Pick<Group, "people">) => accounts(g).sort().join();
  return key({ people }) ? groups.find((g) => key(g) === key({ people })) : undefined;
};
/** 그룹 이름이 이미 있으면 뒤에 숫자를 붙임 (이름은 겹칠 수 없음) */
export function freeName(groups: Pick<Group, "name">[], want: string) {
  const base = want.trim().slice(0, 30) || "내 그룹";
  const used = new Set(groups.map((g) => g.name));
  for (let i = 1; ; i++) {
    const tail = i === 1 ? "" : ` ${i}`;
    const name = base.slice(0, 30 - tail.length) + tail;
    if (!used.has(name)) return name;
  }
}
