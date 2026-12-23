"use client";

import { overlaps, sameKeep, keepOf, isMeeting, type Keep } from "@/lib/avail";
import { saveRoomDays, undoChange } from "@/lib/availApi";
import { dawnEnd, isAllDayOk } from "@/lib/room";
import type { Occupied, SlotMap } from "@/lib/schedule";
import { addDays, DAY, shortDate, today, type DateStr } from "@/lib/time";
import { myAvailMap, type RoomData } from "./useRoomData";

type Win = { start: number; end: number };

/** 게스트가 날짜만 볼 때: 그날을 되는 날(하루 전체) / 안 되는 날로. 뺄 때는 다음 날 새벽으로 넘어간 시간도 같이 뺌 */
export function setDay(map: SlotMap, date: DateStr, on: boolean) {
  if (on) return map.set(date, 0, DAY, 1);
  const next = addDays(date, 1);
  const dawn = dawnEnd(map, next);
  map.set(date, 0, DAY, 0);
  if (dawn) map.set(next, 0, dawn, 0);
}

/** "12/25 (금), 12/26 (토) 외 3일" */
export const dayNames = (dates: DateStr[]) => dates.slice(0, 3).map((d) => shortDate(d)).join(", ") + (dates.length > 3 ? ` 외 ${dates.length - 3}일` : "");

/** 이 방에 넣어 둔 그날의 창. 예전 방식으로 자정에서 나뉜 줄은 이어 붙임 */
export function windowOf(data: RoomData, me: string, date: DateStr): Win | null {
  const rows = data.avail.filter((a) => a.user_id === me && (a.kind ?? "free") === "free");
  const own = rows.filter((a) => a.date === date).sort((a, b) => a.start_min - b.start_min);
  if (!own.length) return null;
  const start = own[0].start_min;
  let end = Math.max(...own.map((a) => a.end_min));
  const dawn = rows.find((a) => a.date === addDays(date, 1) && a.start_min === 0 && a.end_min <= DAY / 2);
  if (end === DAY && start > 0 && dawn) end += dawn.end_min;
  return start === 0 && end >= DAY ? { start: 0, end: DAY } : { start, end };
}

/** 이 방에 넣으려는 시간과 겹치는 일정. 자동 반영을 껐으면 개인 일정은 묻지 않음 */
export function askList(data: RoomData, dates: DateStr[], start = 0, end = DAY): Occupied[] {
  const list = overlaps(data.myEvents, dates, start, end);
  return data.myApply && list.some((o) => !isMeeting(o)) ? list : [];
}

/** 이 방에서 내 일정을 포함하기로 한 날인지 */
export const keepsEvents = (data: RoomData, me: string, date: DateStr) =>
  !!data.myDays.find((d) => d.date === date)?.keep.length || isAllDayOk(myAvailMap(data.room, data.avail, me, "start"), date);

/**
 * 날짜만 볼 때 바꾼 날만 이 방에 저장(직접 고친 날로 표시).
 * keep = 가능한 시간에 포함하기로 한 일정. 시간 포함으로 바꿀 때 유지할지 물을 수 있게 원래 시간을 기억해 둠.
 */
export async function saveDays(data: RoomData, me: string, changes: Map<DateStr, boolean>, keep: Keep[] = []) {
  const { room } = data;
  const on = [...changes].filter(([, v]) => v).map(([d]) => d);
  const off = [...changes].filter(([, v]) => !v).map(([d]) => d);
  const over = on.filter((d) => overlaps(data.myEvents, [d], 0, DAY).some((o) => keep.some((k) => sameKeep(k, keepOf(o)))));
  const before = Object.fromEntries(over.map((d) => [d, windowOf(data, me, d)]));
  const first = on.length ? await saveRoomDays(room.id, on, "all", null, keep) : null;
  try {
    if (off.length) await saveRoomDays(room.id, off, "off");
  } catch (e) {
    if (first) await undoChange(first).catch(() => {}); // 반만 저장된 채로 두지 않음
    throw e;
  }
  forgetDays(room.id, me, [...changes.keys()]);
  if (over.length) write(room.id, me, { ...read(room.id, me), ...before });
}

/* 날짜만 볼 때 "일정이 있어도 되는 날"로 바꾼 날과 그 전 시간. 이 기기에만 두고, 답하면 지움 */
const key = (room: string, me: string) => `moa:kept-days:${room}:${me}`;
type Kept = Record<DateStr, Win | Win[] | null>;
function read(room: string, me: string): Kept {
  try {
    return JSON.parse(localStorage.getItem(key(room, me)) ?? "{}");
  } catch {
    return {};
  }
}
function write(room: string, me: string, days: Kept) {
  try {
    if (Object.keys(days).length) localStorage.setItem(key(room, me), JSON.stringify(days));
    else localStorage.removeItem(key(room, me));
  } catch {
    // 저장소를 못 쓰면 묻지 않고 바꾼 대로 둠
  }
}
export function forgetDays(room: string, me: string, dates: DateStr[]) {
  const days = read(room, me);
  for (const d of dates) delete days[d];
  write(room, me, days);
}

/** 유지할지 아직 묻지 않은 날 (지금도 일정을 포함하고 있고 일정이 남아 있는 날만) */
export function unaskedDays(data: RoomData, me: string) {
  return Object.keys(read(data.room.id, me))
    .filter((d) => d >= today() && keepsEvents(data, me, d) && overlaps(data.myEvents, [d], 0, DAY).length > 0)
    .sort();
}

/** 유지하지 않기: 바꾸기 전 시간으로 되돌리고 내 일정을 다시 반영 */
export async function restoreDays(data: RoomData, me: string, dates: DateStr[]) {
  const old = read(data.room.id, me);
  const groups = new Map<string, { win: Win | null; days: DateStr[] }>();
  for (const d of dates) {
    const v = old[d];
    // 예전 형식은 조각 여러 개
    const win = Array.isArray(v) ? (v.length ? { start: v[0].start, end: v[v.length - 1].end } : null) : (v ?? null);
    const k = JSON.stringify(win);
    groups.set(k, { win, days: [...(groups.get(k)?.days ?? []), d] });
  }
  for (const { win, days } of groups.values()) {
    const all = !win || (win.start === 0 && win.end >= DAY);
    await saveRoomDays(data.room.id, days, all ? "all" : "time", all ? null : win);
  }
  forgetDays(data.room.id, me, dates);
}
