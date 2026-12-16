"use client";

import { sb } from "@/lib/supabase/client";
import type { Profile } from "@/lib/room";

export type Friendship = { id: number; requester: string; addressee: string; status: "pending" | "accepted"; created_at: string; other: Profile };

const P = "id, nickname, tag, avatar_url, kakao_nickname";

/** 내 친구 관계 전부 (받은 요청, 보낸 요청, 친구). other = 상대 프로필 */
export async function fetchFriendships(me: string): Promise<Friendship[]> {
  const { data, error } = await sb()
    .from("friendships")
    .select(`id, requester, addressee, status, created_at, req:profiles!friendships_requester_fkey(${P}), add:profiles!friendships_addressee_fkey(${P})`)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((f) => {
    const row = f as unknown as Omit<Friendship, "other"> & { req: Profile; add: Profile };
    return { id: row.id, requester: row.requester, addressee: row.addressee, status: row.status, created_at: row.created_at, other: row.requester === me ? row.add : row.req };
  });
}

export async function fetchBlocked(): Promise<Profile[]> {
  const { data, error } = await sb().from("blocks").select(`blocked, p:profiles!blocks_blocked_fkey(${P})`);
  if (error) throw error;
  return (data ?? []).map((b) => (b as unknown as { p: Profile }).p);
}

export function fullName(p: Pick<Profile, "nickname" | "tag"> | null | undefined) {
  return p ? `${p.nickname ?? ""}${p.tag ? `#${p.tag}` : ""}` : "";
}
