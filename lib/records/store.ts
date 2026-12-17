"use client";

// 나의 기록 캐시 (lib/categories.ts처럼 모듈 캐시 + useSyncExternalStore).
// 고치면 화면을 먼저 바꾸고, 실패하면 다시 불러와 되돌립니다.
import { useEffect, useSyncExternalStore } from "react";
import { rpc, sb } from "@/lib/supabase/client";
import type { DateStr } from "@/lib/time";
import { fetchBundle, syncRecords } from "./api";
import { removeCovers } from "./cover";
import type { DatePrecision, Play, RecordsBundle, SyncResult, Work } from "./types";

type State = { bundle: RecordsBundle | null; status: "idle" | "loading" | "ok" | "error" };

const initialState: State = { bundle: null, status: "idle" };
let state = initialState;
let generation = 0;
let loading: Promise<SyncResult | null> | null = null;
const subs = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  subs.forEach((f) => f());
}
function patchBundle(f: (b: RecordsBundle) => RecordsBundle) {
  if (state.bundle) set({ bundle: f(state.bundle) });
}

export function subscribeRecords(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
const snapshot = () => state;
const serverSnapshot = () => initialState;

/**
 * 수집(records_sync) 뒤에 통째로 다시 받음. 수집은 1분 안이면 서버가 건너뜀(force로 무시).
 * 새로 들어오거나 정리된 수를 돌려줌 (토스트용)
 */
export function loadRecords({ force = false, sync = true } = {}): Promise<SyncResult | null> {
  const current = generation;
  if (loading) {
    if (!force) return loading;
    // 변경 전에 시작한 조회가 끝난 뒤 최신 DB 상태로 다시 수집한다.
    return loading.catch(() => null).then(() => current === generation ? loadRecords({ force, sync }) : null);
  }
  if (!state.bundle) set({ status: "loading" });
  loading = (async () => {
    try {
      const res = sync ? await syncRecords(force) : null;
      if (current !== generation) return null;
      const bundle = await fetchBundle();
      if (current !== generation) return null;
      set({ bundle, status: "ok" });
      return res;
    } catch (e) {
      if (current === generation && !state.bundle) set({ status: "error" });
      throw e;
    } finally {
      if (current === generation) loading = null;
    }
  })();
  return loading;
}

/** 기록 탭 화면들이 씀. 처음 쓰일 때 한 번 불러옴 */
export function useRecords() {
  const s = useSyncExternalStore(subscribeRecords, snapshot, serverSnapshot);
  useEffect(() => {
    if (state.status === "idle") void loadRecords().catch(() => {});
  }, []);
  return s;
}

/** 기록 탭 밖(일정 편집 등)에서 기록을 바꿨을 때: 이미 받아 둔 게 있으면 다시 받음 */
export function recordsChanged() {
  if (state.bundle) void loadRecords({ sync: false, force: true }).catch(() => {});
}

/** 원본이 없어진 회차: 남기기(직접 넣은 기록으로 바꿈) 또는 지우기 */
export async function resolveSource(ids: string[], keep: boolean) {
  // 지우면 회차가 하나도 안 남는 작품은 DB가 같이 지움 → 그 표지 파일도 지움
  const plays = state.bundle?.plays ?? [];
  const covers = keep
    ? []
    : (state.bundle?.works ?? [])
        .filter((w) => w.cover_path && plays.some((p) => p.work_id === w.id) && plays.every((p) => p.work_id !== w.id || ids.includes(p.id)))
        .map((w) => w.cover_path);
  await rpc("records_resolve_source", { p_ids: ids, p_keep: keep });
  void removeCovers(covers).catch(() => {});
  await loadRecords({ sync: false, force: true });
}

/** 로그아웃·전체 삭제 때 비움 */
export function clearRecords() {
  generation++;
  loading = null;
  set(initialState);
}

const saveError = () => new Error("저장하지 못했어요. 다시 시도해주세요.");

async function guarded(optimistic: () => void, run: () => PromiseLike<{ error: unknown }>) {
  optimistic();
  const { error } = await run();
  if (error) {
    await loadRecords({ sync: false }).catch(() => {});
    throw saveError();
  }
}

export function updatePlays(ids: string[], patch: Partial<Play>) {
  return guarded(
    () => patchBundle((b) => ({ ...b, plays: b.plays.map((p) => (ids.includes(p.id) ? { ...p, ...patch } : p)) })),
    () => sb().from("record_plays").update(patch).in("id", ids),
  );
}

export function updateWork(id: string, patch: Partial<Work>) {
  return guarded(
    () => patchBundle((b) => ({ ...b, works: b.works.map((w) => (w.id === id ? { ...w, ...patch } : w)) })),
    () => sb().from("record_works").update(patch).eq("id", id),
  );
}

/** [참여했어요]: 그 작품의 확인 안 한 자동 기록을 모두 확인함 */
export function confirmWork(workId: string) {
  const ids = (state.bundle?.plays ?? []).filter((p) => p.work_id === workId && p.status === "auto").map((p) => p.id);
  return ids.length ? updatePlays(ids, { status: "confirmed" }) : Promise.resolve();
}

/** 작품 삭제 (자동 기록의 원본은 다시 수집되지 않음) */
export async function deleteWork(workId: string) {
  const cover = state.bundle?.works.find((w) => w.id === workId)?.cover_path;
  patchBundle((b) => ({ ...b, works: b.works.filter((w) => w.id !== workId), plays: b.plays.filter((p) => p.work_id !== workId) }));
  try {
    await rpc("records_delete_work", { p_work: workId });
    void removeCovers([cover]).catch(() => {});
  } catch {
    await loadRecords({ sync: false }).catch(() => {});
    throw new Error("삭제하지 못했어요. 다시 시도해주세요.");
  }
}

export type ManualPlay = { date: DateStr | null; date_precision: DatePrecision; start_min: number | null; end_min: number | null; play_minutes: number | null };

/** 직접 등록: 새 작품 + 회차 하나 (캘린더에는 일정을 만들지 않음) */
export async function addManualWork(title: string, collectionId: string, play: ManualPlay, rating: number | null = null, players: number | null = null): Promise<string> {
  const { data, error } = await sb().from("record_works").insert({ rating, players, title: title.trim(), collection_id: collectionId, title_edited: true }).select("id").single();
  if (error || !data) throw saveError();
  try {
    await addManualPlay(data.id as string, play, false);
  } catch (e) {
    await sb().from("record_works").delete().eq("id", data.id);
    throw e;
  }
  await loadRecords({ sync: false }).catch(() => {});
  return data.id as string;
}

/** 있는 작품에 회차 추가 */
export async function addManualPlay(workId: string, play: ManualPlay, reload = true) {
  const { error } = await sb()
    .from("record_plays")
    .insert({ work_id: workId, source_type: "manual", status: "confirmed", ...play });
  if (error) throw saveError();
  if (reload) await loadRecords({ sync: false }).catch(() => {});
}

/** 회차 지우기: 직접 넣은 회차, 원본이 사라진 회차 (원본이 있는 자동 기록은 지우지 않고 제외) */
export async function deletePlay(id: string) {
  patchBundle((b) => ({ ...b, plays: b.plays.filter((p) => p.id !== id) }));
  const { error } = await sb().from("record_plays").delete().eq("id", id);
  if (error) {
    await loadRecords({ sync: false }).catch(() => {});
    throw new Error("삭제하지 못했어요. 다시 시도해주세요.");
  }
}

/** 컬렉션 순서 (ids 순서대로 0부터) */
export async function reorderCollections(ids: string[]) {
  patchBundle((b) => ({
    ...b,
    collections: ids.map((id, i) => ({ ...b.collections.find((c) => c.id === id)!, position: i })).filter((c) => c.id),
  }));
  const res = await Promise.all(ids.map((id, i) => sb().from("record_collections").update({ position: i }).eq("id", id)));
  if (res.some((r) => r.error)) {
    await loadRecords({ sync: false }).catch(() => {});
    throw new Error("순서를 저장하지 못했어요. 다시 시도해주세요.");
  }
}
