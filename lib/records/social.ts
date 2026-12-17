"use client";
import { sb, rpc } from "@/lib/supabase/client";
import type { Play, Person } from "./types";
export type Group = { id?: string; name: string; people: Person[] };
type RequestInfo = { kind: "share" | "compare"; id: string; title: string; total: number; created: string } & Pick<
  Play,
  "date" | "date_precision" | "start_min" | "end_min"
>;
export type Inbox = RequestInfo & { owner_id: string; answer: null | "new" | "seen" | "withdrawn" | "accepted" };
export type Sent = RequestInfo & { ids: string[]; experienced: number | null; closed: boolean; accepted: number; /** 친구를 끊거나 차단해 빠진 사람 수 */ dropped: number };
export type Requests = { incoming: Inbox[]; outgoing: Sent[] };
export async function getGroups() {
  const { data, error } = await sb().from("record_groups").select("id,name,people").order("name");
  if (error) throw error;
  return data as Group[];
}
export async function saveGroup(group: Group, remove = false) {
  const table = sb().from("record_groups");
  const { error } = await (remove
    ? table.delete().eq("id", group.id)
    : group.id
      ? table.update({ name: group.name, people: group.people }).eq("id", group.id)
      : table.insert(group));
  if (error) throw error;
}
export const requests = () => rpc<Requests>("records_requests");
export const respond = (id: string, action: string, collection?: string, work?: string) =>
  rpc("records_respond", { p_id: id, p_action: action, p_collection: collection || null, p_work: work || null });
