"use client";

import { dawnEnd } from "@/lib/room";
import type { SlotMap } from "@/lib/schedule";
import { addDays, DAY, type DateStr } from "@/lib/time";

/** 날짜만 추천받을 때: 그날을 되는 날(하루 전체) / 안 되는 날로. 뺄 때는 다음 날 새벽으로 넘어간 시간도 같이 뺌 */
export function setDay(map: SlotMap, date: DateStr, on: boolean) {
  if (on) return map.set(date, 0, DAY, 1);
  const next = addDays(date, 1);
  const dawn = dawnEnd(map, next);
  map.set(date, 0, DAY, 0);
  if (dawn) map.set(next, 0, dawn, 0);
}
