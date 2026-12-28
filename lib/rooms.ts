"use client";

import { guestMember, type Guest } from "./roomGuests";
import { sb } from "@/lib/supabase/client";
import type { MemberRow, RoomRow } from "@/lib/room";

export type RoomWithMembers = RoomRow & { room_members: MemberRow[] };

function withGuests(row: RoomWithMembers & {room_guests?: Guest[]}) {
  return { ...row, room_members: [...row.room_members, ...(row.room_guests ?? []).map(g => guestMember(row.id,g))] };
}

const SELECT = "*, room_guests(id,nickname,submitted_at,joined_at), room_members(room_id, user_id, joined_at, submitted_at, prefilled, via_link, confirm_seen_at, join_prompt, seen_at, linked_at, apply_events, response_rev, reminded_at, profiles(id, nickname, tag, avatar_url, kakao_nickname))";

/** 내가 들어간 방. past=true면 끝난 모임(지난 모임) */
export async function fetchMyRooms(past = false): Promise<RoomWithMembers[]> {
  let q = sb().from("rooms").select(SELECT);
  q = past ? q.not("ended_at", "is", null) : q.is("ended_at", null);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(withGuests);
}

export type HostedOpen = Pick<RoomRow, "id" | "name" | "capacity" | "range_end" | "created_at"> & { answers: Pick<MemberRow, "submitted_at">[] };
/** 내가 방장이고 아직 확정하지 않은 방. 홈에서 쓰니 인원과 응답 여부만 */
export async function fetchHostedOpen(me: string): Promise<HostedOpen[]> {
  const { data, error } = await sb()
    .from("rooms")
    .select("id,name,capacity,range_end,created_at,room_guests(submitted_at),room_members(submitted_at)")
    .eq("host_id", me)
    .is("confirmed_date", null)
    .is("ended_at", null);
  if (error) throw error;
  return (data ?? []).map(({ room_guests, room_members, ...r }) => ({ ...r, answers: [...room_members, ...room_guests] }));
}

export async function fetchRoom(id: string): Promise<RoomWithMembers | null> {
  const { data, error } = await sb().from("rooms").select(SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  if (data) (data as RoomWithMembers).room_members.sort((a, b) => a.joined_at.localeCompare(b.joined_at));
  return data ? withGuests(data) : null;
}
