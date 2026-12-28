import { MODE_NAME } from "./avail";
import { linkLabel, type RoomLink } from "./links";
import type { RoomRow } from "./room";
import type { RoomInfo } from "./roomCare";
import { DAY, diffDays, durationLabel, parseDate, WEEKDAYS, type DateStr } from "./time";

// 모임 상태 → 공지 글. 화면과 상관없는 순수 계산이라 나중에 디스코드 자동 공지에서도 그대로 씀.
// 방에 적힌 것만 넣음: 멤버 이름 · 개인 일정 · 불가능한 까닭은 받지도 않음

export type NoticeKind = "invite" | "respond" | "confirmed" | "changed" | "remind";
export const NOTICE_NAME: Record<NoticeKind, string> = { invite: "모집", respond: "일정 등록", confirmed: "확정", changed: "변경", remind: "리마인드" };

export type NoticeInput = {
  room: Pick<RoomRow, "name" | "capacity" | "meet_mode" | "playtime_min" | "range_start" | "range_end" | "use_time" | "confirmed_date" | "confirmed_start" | "confirmed_at" | "ended_at" | "changed_from">;
  /** 들어온 사람과 응답한 사람 수 (게스트 포함) */
  joined: number;
  answered: number;
  info: RoomInfo | null;
  /** 새로 들어올 사람용 초대 링크 / 이미 참여한 회원용 모임 링크 */
  inviteUrl: string;
  roomUrl: string;
  now: Date;
};
export type NoticeOptions = { /** 장소 · 비용 · 준비물 · 공지 */ info: boolean; /** MOA 링크 */ moa: boolean; /** 넣을 외부 링크 */ links: RoomLink[] };

/** 한국 날짜 (보내는 기기의 시간대와 상관없이) */
const kstDay = (t: Date): DateStr => new Date(t.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const startsAt = (date: DateStr, min: number) => Date.parse(`${date}T00:00:00+09:00`) + min * 60000;

export const noticeDay = (d: DateStr) => {
  const x = parseDate(d);
  return `${x.getMonth() + 1}월 ${x.getDate()}일 ${WEEKDAYS[x.getDay()]}요일`;
};
/** 0시부터의 분 → "오후 7시 30분". 0시는 "오전 0시", 12시는 "낮 12시"로 적어 헷갈리지 않게 함 */
export function noticeTime(min: number) {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  const tail = m ? ` ${m}분` : "";
  return h === 12 ? `낮 12시${tail}` : `${h < 12 ? "오전" : "오후"} ${h % 12}시${tail}`;
}
/** "오후 10시 ~ 다음 날 오전 2시". 딱 자정에 끝나면 "자정" */
export const noticeRange = (start: number, len: number) => `${noticeTime(start)} ~ ${start + len === DAY ? "자정" : `${start + len > DAY ? "다음 날 " : ""}${noticeTime(start + len)}`}`;
/** 시작 시각에 맞는 시계 그림 */
const clock = (min: number) => String.fromCodePoint((min % 60 ? 0x1f55c : 0x1f550) + ((Math.floor(min / 60) + 11) % 12));

/** 지금 쓸 수 있는 공지. 맨 앞이 지금 상태에 가장 맞는 것 */
export function noticeKinds({ room, joined, now }: Pick<NoticeInput, "room" | "joined" | "now">): NoticeKind[] {
  if (room.ended_at) return [];
  if (!room.confirmed_date) return joined < Math.max(2, room.capacity ?? joined) ? ["invite", "respond"] : ["respond", "invite"];
  const left = diffDays(kstDay(now), room.confirmed_date);
  const begun = room.use_time === false ? left < 0 : startsAt(room.confirmed_date, room.confirmed_start ?? 0) <= now.getTime();
  const all: NoticeKind[] = [...(room.changed_from ? (["changed"] as const) : []), "confirmed", ...(begun ? [] : (["remind"] as const))];
  // 정하거나 바꾼 지 하루가 안 됐으면 그 소식부터, 그 뒤 하루 전 · 당일에는 리마인드부터
  const fresh = !!room.confirmed_at && now.getTime() - Date.parse(room.confirmed_at) < DAY * 60000;
  return !fresh && !begun && left <= 1 ? ["remind", ...all.filter((k) => k !== "remind")] : all;
}

export function noticeText(kind: NoticeKind, { room, joined, answered, info, inviteUrl, roomUrl, now }: NoticeInput, o: NoticeOptions): string {
  const name = room.name.replace(/\s+/g, " ").trim();
  const timed = room.use_time !== false;
  const mode = room.meet_mode ? `🎮 ${MODE_NAME[room.meet_mode]}` : "";
  const play = `⏳ 예상 소요 시간 ${durationLabel(room.playtime_min)}`;
  const period = `📅 일정 조율 기간 ${noticeDay(room.range_start).replace(/ .요일$/, "")} ~ ${noticeDay(room.range_end).replace(/ .요일$/, "")}`;
  const when = room.confirmed_date
    ? [`📅 ${noticeDay(room.confirmed_date)}`, timed ? `${clock(room.confirmed_start ?? 0)} ${noticeRange(room.confirmed_start ?? 0, room.playtime_min)}` : "⏰ 시작 시간은 아직 정하지 않았어요"]
    : [];
  const people = `👥 참여 인원 ${joined}명`;
  const place = o.info && info?.place ? `📍 ${info.place}` : "";
  const cost = o.info && info?.cost ? `💰 ${info.cost}` : "";
  const extra = o.info ? [info?.bring ? `🎒 준비물\n${info.bring}` : "", info?.notice ? `📢 ${info.notice}` : ""] : [];
  // 문단 = 줄 목록. 빈 줄과 빈 문단은 빠짐
  const blocks: string[][] = [];
  let go = "모임 확인하기";
  if (kind === "invite") {
    blocks.push([`🌼 ${name} 모임에 초대해요!`], [mode, room.capacity ? `👥 모집 인원 ${room.capacity}명` : "", play, period, place, cost], ...extra.map((x) => [x]), [`참여할 수 있는 날짜${timed ? "와 시간을" : "를"} 등록해 주세요.`]);
    go = "MOA에서 참여하기";
  } else if (kind === "respond") {
    const done = joined > 0 && answered >= joined;
    blocks.push(
      [`🌼 ${name} 일정 조율 중이에요!`],
      [done ? `지금 들어온 ${joined}명이 모두 일정을 등록했어요.` : `현재 ${joined}명 중 ${answered}명이 일정을 등록했어요.`],
      [period, place, cost],
      ...extra.map((x) => [x]),
      done ? ["바뀐 일정이 있으면 날짜를 정하기 전에 고쳐 주세요."] : ["아직 등록하지 않으신 분들은", `가능한 날짜${timed ? "와 시간을" : "를"} 입력해 주세요.`],
    );
    go = done ? "일정 확인하기" : "일정 등록하기";
  } else if (kind === "changed" && room.changed_from) {
    const { date, start } = room.changed_from;
    const line = (d: DateStr, s: number | null) => `${noticeDay(d)} ${s === null ? "(시간 미정)" : noticeTime(s)}`;
    blocks.push([`🌼 ${name} 일정이 바뀌었어요!`], ["기존 일정", line(date, start)], ["바뀐 일정", timed ? `${noticeDay(room.confirmed_date!)} ${noticeRange(room.confirmed_start ?? 0, room.playtime_min)}` : line(room.confirmed_date!, null)], [mode, place, cost], ...extra.map((x) => [x]), ["바뀐 일정을 확인해 주세요."]);
  } else if (kind === "remind") {
    const left = diffDays(kstDay(now), room.confirmed_date!);
    blocks.push([left <= 0 ? `🌼 오늘은 ${name} 모임 날이에요!` : left === 1 ? `🌼 내일은 ${name} 모임 날이에요!` : `🌼 ${name} 모임이 ${left}일 남았어요!`], [...when, mode, place, cost], ...extra.map((x) => [x]));
  } else {
    blocks.push([`🌼 ${name} 모임이 확정됐어요!`], [...when, timed ? play : "", people, mode, place, cost], ...extra.map((x) => [x]));
    go = "MOA에서 모임 확인하기";
  }
  if (o.links.length) blocks.push(["🚪 모임 바로가기", ...o.links.map((l) => `${linkLabel(l)}: ${l.url}`)]);
  if (o.moa) blocks.push([`🔗 ${go}`, kind === "invite" ? inviteUrl : roomUrl]);
  return blocks
    .map((b) => b.filter(Boolean).join("\n"))
    .filter(Boolean)
    .join("\n\n");
}
