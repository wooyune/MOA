"use client";

import { sb } from "@/lib/supabase/client";

/** 일정 카테고리. color null = 회색. 카테고리 없는 일정은 "기본"(회색) */
export type Category = { id: string; name: string; color: string | null; position: number };

let cache: Category[] | null = null;
/** 계정이 바뀌면 올라감. 그 전에 시작한 요청의 답은 버림 */
let generation = 0;
let loading: Promise<Category[]> | null = null;
const subs = new Set<() => void>();

export function subscribeCategories(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
export const categoriesSnapshot = () => cache;

/** 바뀌면 화면들(홈 캘린더 등)이 일정을 다시 불러오도록 알림 */
function changed(next: Category[], mine = generation) {
  if (mine !== generation) return;
  cache = next;
  subs.forEach((f) => f());
  if (typeof window !== "undefined") window.dispatchEvent(new Event("moa:categories"));
}

export async function loadCategories(force = false): Promise<Category[]> {
  if (cache && !force) return cache;
  if (!loading) {
    const mine = generation;
    loading = (async () => {
      const { data, error } = await sb().from("categories").select("id,name,color,position").order("position").order("created_at");
      if (mine !== generation) throw new Error("계정이 바뀌었어요. 다시 시도해주세요.");
      loading = null;
      if (error) throw new Error("카테고리를 불러오지 못했어요. 다시 시도해주세요.");
      cache = (data ?? []) as Category[];
      subs.forEach((f) => f());
      return cache;
    })();
  }
  return loading;
}

const nameError = (e: { code?: string; message?: string }) =>
  e.code === "23505" ? new Error("같은 이름의 카테고리가 있어요") : new Error("저장하지 못했어요. 다시 시도해주세요.");

export async function addCategory(name: string, color: string | null) {
  const mine = generation;
  const list = await loadCategories();
  const { data, error } = await sb()
    .from("categories")
    .insert({ name: name.trim(), color, position: list.length ? Math.max(...list.map((c) => c.position)) + 1 : 0 })
    .select("id,name,color,position")
    .single();
  if (error) throw nameError(error);
  changed([...list, data as Category], mine);
  return data as Category;
}

export async function updateCategory(id: string, name: string, color: string | null) {
  const mine = generation;
  const { error } = await sb().from("categories").update({ name: name.trim(), color }).eq("id", id);
  if (error) throw nameError(error);
  changed((cache ?? []).map((c) => (c.id === id ? { ...c, name: name.trim(), color } : c)), mine);
}

export async function deleteCategory(id: string) {
  const mine = generation;
  const { error } = await sb().from("categories").delete().eq("id", id);
  if (error) throw new Error("삭제하지 못했어요. 다시 시도해주세요.");
  changed((cache ?? []).filter((c) => c.id !== id), mine);
}

/** 순서 바꾸기: ids 순서대로 position을 0부터 다시 매김. 화면은 먼저 바꾸고, 실패하면 다시 불러옴 */
export async function reorderCategories(ids: string[]) {
  const mine = generation;
  const list = cache ?? [];
  const next = ids.map((id, i) => ({ ...list.find((c) => c.id === id)!, position: i })).filter((c) => c.id);
  const moved = next.filter((c) => list.find((o) => o.id === c.id)?.position !== c.position);
  changed(next);
  const res = await Promise.all(moved.map((c) => sb().from("categories").update({ position: c.position }).eq("id", c.id)));
  if (res.some((r) => r.error)) {
    await loadCategories(true).catch(() => {});
    changed(cache ?? [], mine);
    throw new Error("순서를 저장하지 못했어요. 다시 시도해주세요.");
  }
}

/** 로그아웃하거나 계정이 바뀌면 비움 */
export function clearCategories() {
  generation++;
  cache = null;
  loading = null;
  subs.forEach((f) => f());
}
