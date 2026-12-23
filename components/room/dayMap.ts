"use client";

import { dawnEnd, isAllDayOk, roomDays } from "@/lib/room";
import { busyMap, type SlotMap } from "@/lib/schedule";
import { addDays, DAY, shortDate, today, type DateStr } from "@/lib/time";
import { myAvailMap, saveMyAvail, type RoomData } from "./useRoomData";

type Seg = { start: number; end: number };

/** 날짜만 볼 때: 그날을 되는 날(하루 전체) / 안 되는 날로. 뺄 때는 다음 날 새벽으로 넘어간 시간도 같이 뺌 */
export function setDay(map: SlotMap, date: DateStr, on: boolean) {
  if (on) return map.set(date, 0, DAY, 1);
  const next = addDays(date, 1);
  const dawn = dawnEnd(map, next);
  map.set(date, 0, DAY, 0);
  if (dawn) map.set(next, 0, dawn, 0);
}

/** 고른 날 가운데 [start, end) 안에 내 일정·종일 불가능이 있는 날 */
export function plannedDays({ room, myEvents, myDayOffs }: RoomData, dates: DateStr[], start = 0, end = DAY) {
  const busy = busyMap(room.range_start, roomDays(room), myEvents, myDayOffs);
  return dates.filter((d) => busy.segmentsOn(d).some((s) => s.start < end && s.end > start));
}

/** "12/25 (금), 12/26 (토) 외 3일" */
export const dayNames = (dates: DateStr[]) => dates.slice(0, 3).map((d) => shortDate(d)).join(", ") + (dates.length > 3 ? ` 외 ${dates.length - 3}일` : "");

/**
 * 날짜만 볼 때 바꾼 날만 고쳐 저장(나머지 날에 넣어 둔 시간은 그대로).
 * over = 내 일정이 있어도 되는 날로 넣기로 한 날. 이 방에서만 일정을 무시하고(kind=start 0~24시),
 * 시간 포함으로 바꿀 때 유지할지 물을 수 있게 원래 시간을 기억해 둠(first = 처음 제출이라 원래 시간이 없음).
 */
export async function saveDays(data: RoomData, me: string, changes: Map<DateStr, boolean>, over: DateStr[], { guestSave, first }: { guestSave?: (map: SlotMap) => Promise<void>; first?: boolean } = {}) {
  const { room, avail } = data;
  const free = myAvailMap(room, avail, me);
  const before = Object.fromEntries(over.map((d) => [d, first ? [{ start: 0, end: DAY }] : free.segmentsOn(d)]));
  for (const [d, on] of changes) setDay(free, d, on);
  if (guestSave) return guestSave(free);
  const picked = myAvailMap(room, avail, me, "start");
  let touched = false;
  for (const d of changes.keys()) {
    const ignore = over.includes(d);
    if (!ignore && !picked.segmentsOn(d).length) continue;
    picked.set(d, 0, DAY, ignore ? 1 : 0);
    touched = true;
  }
  await saveMyAvail(room.id, me, free);
  if (touched) await saveMyAvail(room.id, me, picked, "start");
  forgetDays(room.id, me, [...changes.keys()]);
  if (over.length) write(room.id, me, { ...read(room.id, me), ...before });
}

/* 날짜만 볼 때 "일정이 있어도 되는 날"로 바꾼 날과 그 전 시간. 이 기기에만 두고, 답하면 지움 */
const key = (room: string, me: string) => `moa:kept-days:${room}:${me}`;
function read(room: string, me: string): Record<DateStr, Seg[]> {
  try {
    return JSON.parse(localStorage.getItem(key(room, me)) ?? "{}");
  } catch {
    return {};
  }
}
function write(room: string, me: string, days: Record<DateStr, Seg[]>) {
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

/** 유지할지 아직 묻지 않은 날 (지금도 일정을 무시하고 있고 일정이 남아 있는 날만) */
export function unaskedDays(data: RoomData, me: string) {
  const picked = myAvailMap(data.room, data.avail, me, "start");
  return plannedDays(data, Object.keys(read(data.room.id, me)).filter((d) => d >= today() && isAllDayOk(picked, d))).sort();
}

/** 유지하지 않기: 바꾸기 전 시간으로 되돌리고 내 일정을 다시 반영 */
export async function restoreDays(data: RoomData, me: string, dates: DateStr[]) {
  const { room, avail } = data;
  const old = read(room.id, me);
  const free = myAvailMap(room, avail, me);
  const picked = myAvailMap(room, avail, me, "start");
  for (const d of dates) {
    free.set(d, 0, DAY, 0);
    for (const s of old[d] ?? []) free.set(d, s.start, s.end, 1);
    picked.set(d, 0, DAY, 0);
  }
  await saveMyAvail(room.id, me, picked, "start");
  await saveMyAvail(room.id, me, free);
  forgetDays(room.id, me, dates);
}
