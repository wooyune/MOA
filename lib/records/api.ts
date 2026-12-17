"use client";

// 나의 기록 서버 호출. 화면은 store.ts를 거쳐 씀
import { rpc, sb } from "@/lib/supabase/client";
import { addMonths, addDays, today, type DateStr } from "@/lib/time";
import type { CollectRange, Collection, CollectionLink, Play, RecordsBundle, SyncResult, Work } from "./types";

const COLLECTION_COLS = "id,name,icon,color,position,link_default,default_collect_from";
const WORK_COLS = "id,collection_id,title,title_edited,source_series,source_room,dup_hint,created_at";
const PLAY_COLS =
  "id,work_id,source_type,source_key,source_event_id,source_room_id,source_gone,src_title,date,date_precision,start_min,end_min,time_edited,status,seq_override,created_at";

/** 컬렉션·연결·작품·회차를 한 번에 (한 사람 수백~수천 줄이라 통째로 받아 화면에서 계산) */
export async function fetchBundle(): Promise<RecordsBundle> {
  const [c, l, w, p] = await Promise.all([
    sb().from("record_collections").select(COLLECTION_COLS).order("position").order("created_at"),
    sb().from("record_collection_links").select("category_id,collection_id,collect_from"),
    sb().from("record_works").select(WORK_COLS),
    sb().from("record_plays").select(PLAY_COLS).limit(10000),
  ]);
  const err = c.error ?? l.error ?? w.error ?? p.error;
  if (err) throw err;
  return {
    collections: (c.data ?? []) as Collection[],
    links: (l.data ?? []) as CollectionLink[],
    works: (w.data ?? []) as Work[],
    plays: (p.data ?? []) as Play[],
  };
}

export const syncRecords = (force = false) => rpc<SyncResult>("records_sync", { p_force: force });

/** 수집 시작일 (null = 전부) */
export function collectFrom(r: CollectRange): DateStr | null {
  const t = today();
  if (r === "1y") return addMonths(t, -12);
  if (r === "3m") return addMonths(t, -3);
  if (r === "now") return addDays(t, 1);
  return null;
}

export type Preview = { total: number; by_category: { category_id: string | null; kind: "event" | "meeting"; count: number }[] };

export const previewRecords = (categoryIds: string[], linkDefault: boolean, from: DateStr | null) =>
  rpc<Preview>("records_preview", { p_category_ids: categoryIds, p_link_default: linkDefault, p_from: from });

/** 켜기: 카테고리마다 같은 이름의 컬렉션을 만들거나 찾아서 연결하고 수집까지 */
export const enableRecords = (links: { category_id: string | null; name: string }[], from: DateStr | null) =>
  rpc<SyncResult>("records_enable", { p_links: links, p_from: from });

export const disableRecords = () => rpc("records_disable");
export const resumeRecords = (fillGap: boolean) => rpc<SyncResult>("records_resume", { p_fill_gap: fillGap });
export const deleteAllRecords = () => rpc("records_delete_all");
export const setMeetingCategory = (room: string, category: string | null) => rpc("set_meeting_category", { p_room: room, p_category: category });

/** 내 연결만 가볍게 (카테고리 시트에서) */
export async function fetchLinks() {
  const [l, d] = await Promise.all([
    sb().from("record_collection_links").select("category_id,collection_id,collect_from"),
    sb().from("record_collections").select("id,name").eq("link_default", true).maybeSingle(),
  ]);
  if (l.error) throw l.error;
  return { links: (l.data ?? []) as CollectionLink[], defaultCollection: (d.data as { id: string; name: string } | null) ?? null };
}
