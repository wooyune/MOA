"use client";

import { useSyncExternalStore } from "react";
import { rpc } from "@/lib/supabase/client";

/** 운영자가 켜고 끄는 기능. 켜졌는지는 DB(`my_features`)가 정하고, 여기 값은 메뉴를 보일지에만 씀 */
export const FEATURE_KEYS = ["feedback", "news", "stats"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
/** news: 안 읽은 소식 수 */
export type Features = { keys: FeatureKey[]; news: number };

export const NO_FEATURES: Features = { keys: [], news: 0 };

/** 모르는 값은 버림. 못 알아보면 모두 꺼짐 */
export function parseFeatures(v: unknown): Features {
  const { keys, news } = (v ?? {}) as { keys?: unknown; news?: unknown };
  if (!Array.isArray(keys)) return NO_FEATURES;
  return { keys: FEATURE_KEYS.filter((k) => keys.includes(k)), news: Number.isInteger(news) && (news as number) > 0 ? (news as number) : 0 };
}

const EVERY = 10 * 60e3;
const RETRY = 60e3;

/** 한 사람의 값만 담음. 사람이 바뀌면 clear, 그 전에 보낸 요청의 답은 버림 */
export function createFeatures(ask: () => Promise<unknown>, clock: () => number = Date.now) {
  let state = NO_FEATURES;
  let next = -Infinity;
  let turn = 0;
  const subs = new Set<() => void>();
  const set = (v: Features) => {
    state = v;
    subs.forEach((f) => f());
  };
  return {
    get: () => state,
    subscribe: (f: () => void) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    /** 10분에 한 번만 물음(force면 바로). 실패는 조용히 넘기고 1분 뒤부터 다시 */
    load: async (force = false) => {
      if (!force && clock() < next) return;
      next = clock() + EVERY;
      const mine = ++turn;
      try {
        const v = parseFeatures(await ask());
        if (mine === turn) set(v);
      } catch {
        if (mine === turn) next = clock() + RETRY;
      }
    },
    clear: () => {
      turn++;
      next = -Infinity;
      set(NO_FEATURES);
    },
  };
}

const store = createFeatures(() => rpc("my_features"));
export const loadFeatures = store.load;
export const clearFeatures = store.clear;

export function useFeatures() {
  const f = useSyncExternalStore(store.subscribe, store.get, () => NO_FEATURES);
  return { ...f, on: (k: FeatureKey) => f.keys.includes(k), reload: () => void store.load(true) };
}
