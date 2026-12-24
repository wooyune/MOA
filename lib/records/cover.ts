"use client";

// 표지: 비공개 버킷 covers, 경로 {uid}/{work}-{시각}.jpg. 4:3으로 잘라 800×600 JPEG(300KB 아래)로 줄여 올림.
// 화면은 서명 주소(1시간)를 한 번에 받아 모듈 캐시에 둠
import { useEffect, useSyncExternalStore } from "react";
import { sb } from "@/lib/supabase/client";

const BUCKET = "covers";
const W = 800;
const H = 600;
const MAX = 300 * 1024;

async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const ratio = W / H;
  let sw = bmp.width;
  let sh = bmp.height;
  if (sw / sh > ratio) sw = sh * ratio;
  else sh = sw / ratio;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.getContext("2d")!.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, W, H);
  bmp.close();
  for (const q of [0.85, 0.75, 0.6, 0.45]) {
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", q));
    if (blob && blob.size <= MAX) return blob;
  }
  throw new Error("사진이 너무 커요. 다른 사진을 골라 주세요.");
}

/** 올리고 경로를 돌려줌 (예전 파일 지우기는 부르는 쪽에서 작품을 바꾼 뒤) */
export async function uploadCover(uid: string, workId: string, file: File): Promise<string> {
  const blob = await shrink(file);
  const path = `${uid}/${workId}-${Date.now()}.jpg`;
  const { error } = await sb().storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (error) throw new Error("표지를 올리지 못했어요. 다시 시도해주세요.");
  return path;
}

export async function removeCovers(paths: (string | null | undefined)[]) {
  const list = paths.filter((p): p is string => !!p);
  if (list.length) await sb().storage.from(BUCKET).remove(list);
  for (const p of list) urls.delete(p);
}

/** 탈퇴·기록 전체 삭제: 내 폴더를 비움 */
export async function removeAllCovers(uid: string) {
  const store = sb().storage.from(BUCKET);
  for (let i = 0; i < 20; i++) {
    const { data } = await store.list(uid, { limit: 100 });
    if (!data?.length) return;
    await store.remove(data.map((f) => `${uid}/${f.name}`));
  }
}

// 서명 주소 캐시 (만료 5분 전까지 씀)
const urls = new Map<string, { url: string; until: number }>();
const subs = new Set<() => void>();
let version = 0;
let generation = 0;
let pending: Set<string> = new Set();
const inflight = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** 계정이 바뀌면 비움 */
export function clearCoverUrls() {
  generation++;
  urls.clear();
  pending = new Set();
  inflight.clear();
  version++;
  subs.forEach((f) => f());
}

function flush() {
  const mine = generation;
  timer = null;
  const list = [...pending];
  pending = new Set();
  if (!list.length) return;
  list.forEach((p) => inflight.add(p));
  void sb()
    .storage.from(BUCKET)
    .createSignedUrls(list, 3600)
    .then(({ data }) => {
      if (mine !== generation) return;
      const until = Date.now() + 55 * 60 * 1000;
      for (const x of data ?? []) if (x.signedUrl && x.path) urls.set(x.path, { url: x.signedUrl, until });
      version++;
      subs.forEach((f) => f());
    })
    .finally(() => mine === generation && list.forEach((p) => inflight.delete(p)));
}

function want(path: string) {
  const hit = urls.get(path);
  if ((hit && hit.until > Date.now()) || inflight.has(path)) return;
  pending.add(path);
  if (!timer) timer = setTimeout(flush, 30);
}

/** 표지 주소 (없거나 아직이면 null → 기본 표지) */
export function useCoverUrl(path: string | null | undefined): string | null {
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => version,
    () => 0,
  );
  useEffect(() => {
    if (path) want(path);
  }, [path]);
  return path ? (urls.get(path)?.url ?? null) : null;
}
