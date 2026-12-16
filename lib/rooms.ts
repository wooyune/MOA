"use client";

import { sb } from "@/lib/supabase/client";
import type { MemberRow, RoomRow } from "@/lib/room";

export type RoomWithMembers = RoomRow & { room_members: MemberRow[] };

const SELECT = "*, room_members(room_id, user_id, joined_at, submitted_at, prefilled, via_link, confirm_seen_at, join_prompt, seen_at, profiles(id, nickname, tag, avatar_url, kakao_nickname))";

/** 내가 들어간 방. past=true면 끝난 모임(지난 모임) */
export async function fetchMyRooms(past = false): Promise<RoomWithMembers[]> {
  let q = sb().from("rooms").select(SELECT);
  q = past ? q.not("ended_at", "is", null) : q.is("ended_at", null);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as RoomWithMembers[];
}

export async function fetchRoom(id: string): Promise<RoomWithMembers | null> {
  const { data, error } = await sb().from("rooms").select(SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  if (data) (data as RoomWithMembers).room_members.sort((a, b) => a.joined_at.localeCompare(b.joined_at));
  return data as RoomWithMembers | null;
}
