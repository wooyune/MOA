import { computeRoom, type AvailRow, type BusyRow, type RoomCalc } from "./room";
import type { RoomWithMembers } from "./rooms";
import { today } from "./time";

export function alternatives(room: RoomWithMembers, calc: RoomCalc, avail: AvailRow[], busy: BusyRow[]) {
  const date = today();
  const dates = (result: RoomCalc, count: number) => [...result.stats.values()].filter((s) => s.date >= date && s.best === count && s.start !== null);
  if (!calc.complete || dates(calc, calc.total).length) return null;
  const simulate = (patch: Partial<RoomWithMembers>) => dates(computeRoom({ ...room, ...patch }, room.room_members, avail, busy), calc.total);
  return {
    flexible: room.pref_start === null ? [] : simulate({ pref_start: null, pref_end: null }),
    shorter: room.playtime_min > 30 ? simulate({ playtime_min: room.playtime_min - 30 }) : [],
    fewer: calc.total > 2 ? dates(calc, calc.total - 1) : [],
  };
}
