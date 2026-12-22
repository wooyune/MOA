"use client";

import { dawnEnd, roomDays } from "@/lib/room";
import { busyMap, type SlotMap } from "@/lib/schedule";
import { addDays, DAY, type DateStr } from "@/lib/time";
import { myAvailMap, saveMyAvail, type RoomData } from "./useRoomData";

/** 날짜만 맞추는 방: 그날을 되는 날(하루 전체) / 안 되는 날로. 뺄 때는 다음 날 새벽으로 넘어간 시간도 같이 뺌 */
export function setDay(map: SlotMap, date: DateStr, on: boolean) {
  if (on) return map.set(date, 0, DAY, 1);
  const next = addDays(date, 1);
  const dawn = dawnEnd(map, next);
  map.set(date, 0, DAY, 0);
  if (dawn) map.set(next, 0, dawn, 0);
}

/** 바꾼 날만 고쳐 저장(나머지 날에 넣어 둔 시간은 그대로). 일정이 꽉 찬 날을 "돼요"로 고르면 start 표시로 일정보다 앞세움 */
export async function saveDays(data: RoomData, me: string, changes: Map<DateStr, boolean>, guestSave?: (map: SlotMap) => Promise<void>) {
  const { room, avail, myEvents, myDayOffs } = data;
  const free = myAvailMap(room, avail, me);
  for (const [d, on] of changes) setDay(free, d, on);
  if (guestSave) return guestSave(free);
  const picked = myAvailMap(room, avail, me, "start");
  const busy = busyMap(room.range_start, roomDays(room), myEvents, myDayOffs);
  let touched = false;
  for (const [d, on] of changes) {
    const full = on && busy.run(busy.index(d, 0), 48);
    if (!full && !picked.segmentsOn(d).length) continue;
    picked.set(d, 0, DAY, full ? 1 : 0);
    touched = true;
  }
  await saveMyAvail(room.id, me, free);
  if (touched) await saveMyAvail(room.id, me, picked, "start");
}
