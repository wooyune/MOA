import type { AvailRow, MemberRow } from "./room";
import type { SlotMap } from "./schedule";
import { addDays } from "./time";

export type Slot = Pick<AvailRow, "date" | "start_min" | "end_min">;
export type Guest = { id: string; nickname: string; joined_at: string; submitted_at: string | null; slots?: Slot[] };

export function guestMember(roomId: string, guest: Guest): MemberRow {
  return {
    room_id: roomId,
    user_id: guest.id,
    guest: true,
    via_link: true,
    joined_at: guest.joined_at,
    submitted_at: guest.submitted_at,
    join_prompt: false,
    seen_at: null,
    confirm_seen_at: null,
    prefilled: true,
    profiles: { id: guest.id, nickname: guest.nickname, tag: null, avatar_url: null },
  };
}

export function slotRows(map: SlotMap): Slot[] {
  const slots: Slot[] = [];
  for (let i = 0; i < map.days; i++) {
    const date = addDays(map.base, i);
    for (const row of map.segmentsOn(date)) slots.push({ date, start_min: row.start, end_min: row.end });
  }
  return slots;
}
