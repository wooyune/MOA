"use client";

import { useMemo } from "react";
import { computeRoom, freeMaps, isDateOnly, type RoomCalc } from "@/lib/room";
import { barsOn, bestStarts } from "@/lib/roomDays";
import type { SlotMap } from "@/lib/schedule";
import type { DateStr } from "@/lib/time";
import type { RoomData } from "./useRoomData";

export type View = "date" | "time";

/**
 * 추천·달력·날짜 상세가 함께 쓰는 계산. day = 날짜 기준, time = 시간까지.
 * view는 내가 보는 방식일 뿐 방 설정과 확정에는 영향을 주지 않음.
 */
export function useBoard(data: RoomData, want: View | null) {
  return useMemo(() => {
    const { room, avail, busy } = data;
    const calcOf = (use_time: boolean) => computeRoom({ ...room, use_time }, room.room_members, avail, busy);
    const day = calcOf(false);
    const time = calcOf(true);
    const own: View = isDateOnly(room) ? "date" : "time";
    const view = want ?? own;
    const maps: Map<string, SlotMap> = freeMaps({ ...room, use_time: true }, avail, busy);
    return { data, room, day, time, own, view, calc: view === "date" ? day : time, maps };
  }, [data, want]);
}
export type Board = ReturnType<typeof useBoard>;

/** 그날 한 줄로 정리: 되는 사람, 어려운 사람, 시작할 수 있는 시각 */
export function dayFacts(b: Board, date: DateStr, picked: number | null = null) {
  const starts = bestStarts(b.time, b.room, date);
  const start = picked ?? starts[0] ?? null;
  const okAt = (t: number | null) => (t === null ? [] : b.time.startsOn(date)[t / 30].ok);
  const byDay = b.day.startsOn(date)[0].ok;
  const ok = b.view === "date" ? byDay : okAt(start);
  return { starts, start, ok, byDay, best: okAt(starts[0] ?? null), ...missing(b.day, date, ok) };
}

/** 응답했지만 어려운 사람과, 그날을 아직 안 정한 사람 */
export function missing(calc: RoomCalc, date: DateStr, ok: string[]) {
  const rest = calc.submitted.filter((u) => !ok.includes(u));
  return { no: rest.filter((u) => !calc.isUnset(u, date)), unset: rest.filter((u) => calc.isUnset(u, date)) };
}

export const barsOf = (b: Board, user: string, date: DateStr) => barsOn(b.maps.get(user), date, b.view === "time");
