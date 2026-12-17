"use client";

// 나의 기록 서버 호출. 화면은 store.ts를 거쳐 씀
import { rpc, sb } from "@/lib/supabase/client";
import { addMonths, addDays, today, type DateStr } from "@/lib/time";
import type { CollectRange, Collection, CollectionLink, Play, RecordsBundle, SyncResult, Work } from "./types";

const COLLECTION_COLS = "id,name,icon,color,position,link_default,default_collect_from";
const WORK_COLS = "id,collection_id,title,title_edited,source_series,source_room,dup_hint,created_at,rating,players,one_liner,cover_path,review,spoiler_memo";
// 아직 0025가 없는 환경에서도 기존 회차를 읽을 수 있게 한다.
const PLAY_COLS = "*";

// PostgREST 응답 상한으로 인해 작품 수와 참여 횟수가 조용히 잘리지 않도록 한다.
async function pages<T extends { id: string }>(table: string, cols: string): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    let query = sb().from(table).select(cols).order("id").limit(200);
    if (rows.length) query = query.gt("id", rows[rows.length - 1].id);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...(data as unknown as T[]));
    if (data.length < 200) return rows;
  }
}

export async function fetchBundle(): Promise<RecordsBundle> {
  const [c, l, w, p] = await Promise.all([
    sb().from("record_collections").select(COLLECTION_COLS).order("position").order("created_at"),
    sb().from("record_collection_links").select("category_id,collection_id,collect_from"),
    pages<Work>("record_works", WORK_COLS),
    pages<Play>("record_plays", PLAY_COLS),
  ]);
  const err = c.error ?? l.error;
  if (err) throw err;
  return {
    collections: (c.data ?? []) as Collection[],
    links: (l.data ?? []) as CollectionLink[],
    works: w,
    plays: p,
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

/**
 * 연결을 끊을 때 고르면: 끊은 카테고리에서 모인 자동 기록 중 손대지 않은 것(상태 "자동", 시간·메모·후기 없음,
 * 작품에도 별점·후기·이름 고침 없음)만 지우고, 그래서 빈 자동 작품도 지웁니다. 지운 수를 돌려줌.
 * 연결이 끊긴 뒤라 다시 모이지 않고, 다시 연결하면 그때 새로 모입니다.
 */
export async function pruneAutoRecords(catKeys: string[], defaultKey: string): Promise<number> {
  const cats = catKeys.filter((k) => k !== defaultKey);
  const withDefault = catKeys.includes(defaultKey);
  if (!cats.length && !withDefault) return 0;
  const untouched = () =>
    sb()
      .from("record_plays")
      .select("*")
      .in("source_type", ["event", "meeting"])
      .eq("status", "auto")
      .eq("time_edited", false)
      .is("role", null)
      .is("character", null)
      .is("memo", null)
      .is("review", null)
      .is("seq_override", null)
      .is("run_id", null);
  const res = await Promise.all([
    cats.length ? untouched().in("src_category", cats) : null,
    withDefault ? untouched().is("src_category", null).eq("source_type", "event") : null,
  ]);
  const found: { id: string; work_id: string }[] = [];
  for (const r of res) {
    if (!r) continue;
    if (r.error) throw r.error;
    found.push(...(r.data ?? []).filter(p=>!p.campaign && !p.people?.length));
  }
  if (!found.length) return 0;
  const workIds = [...new Set(found.map((p) => p.work_id))];
  const { data: works, error: e1 } = await sb()
    .from("record_works")
    .select("id")
    .in("id", workIds)
    .eq("title_edited", false)
    .eq("collection_edited", false)
    .is("rating", null)
    .is("one_liner", null)
    .is("review", null)
    .is("spoiler_memo", null)
    .is("cover_path", null);
  if (e1) throw e1;
  const clean = new Set((works ?? []).map((w) => w.id as string));
  const ids = found.filter((p) => clean.has(p.work_id)).map((p) => p.id);
  if (!ids.length) return 0;
  const { error: e2 } = await sb().from("record_plays").delete().in("id", ids);
  if (e2) throw e2;
  // 회차가 하나도 안 남은 자동 작품 정리
  const { data: left, error: e3 } = await sb().from("record_plays").select("work_id").in("work_id", [...clean]);
  if (e3) throw e3;
  const keep = new Set((left ?? []).map((p) => p.work_id as string));
  const empty = [...clean].filter((id) => !keep.has(id));
  if (empty.length) {
    const { error } = await sb().from("record_works").delete().in("id", empty).or("source_series.not.is.null,source_room.not.is.null");
    if (error) throw error;
  }
  return ids.length;
}

/** 컬렉션의 작품을 통째로 다른 컬렉션으로 (컬렉션은 그대로 둠) */
export async function moveCollectionWorks(from: string, to: string) {
  const { error } = await sb().from("record_works").update({ collection_id: to, collection_edited: true }).eq("collection_id", from);
  if (error) throw error;
}

/** 컬렉션의 연결(카테고리·"기본")을 모두 끊음 */
export async function unlinkCollection(c: Pick<Collection, "id" | "link_default">) {
  const { error } = await sb().from("record_collection_links").delete().eq("collection_id", c.id);
  if (error) throw error;
  if (c.link_default) {
    const { error: e } = await sb().from("record_collections").update({ link_default: false }).eq("id", c.id);
    if (e) throw e;
  }
}

/**
 * 지우려는 일정에서 나온 회차 id (일정을 지우기 전에 "기록을 남길까요?"를 묻는 데 씀)
 * - this: 그날 회차만 / after: 그날부터 / all: 그 일정에서 나온 회차 전부
 */
export async function playsFromEvent(ev: { id: string; series_id?: string | null }, occurrence: DateStr, scope: "all" | "this" | "after") {
  const series = ev.series_id ?? ev.id;
  let q = sb().from("record_plays").select("id").eq("source_type", "event").in("status", ["auto", "confirmed"]);
  q = scope === "this" ? q.eq("source_key", `e:${series}:${occurrence}`) : q.eq("source_event_id", ev.id);
  if (scope === "after") q = q.gte("date", occurrence);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((p) => p.id as string);
}
