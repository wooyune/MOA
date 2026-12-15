import { sb } from "@/lib/supabase/client";

const BUCKET = "avatars";
const SIZE = 256;

/** 고른 사진을 가운데 정사각형으로 잘라 256px JPEG로 줄입니다. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  canvas.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bmp.close();
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("encode"))), "image/jpeg", 0.85));
}

/** 내 폴더의 사진을 지웁니다. keep은 남길 파일 경로. */
export async function removeMyPhotos(uid: string, keep?: string) {
  const store = sb().storage.from(BUCKET);
  const { data } = await store.list(uid);
  const paths = (data ?? []).map((f) => `${uid}/${f.name}`).filter((p) => p !== keep);
  if (paths.length) await store.remove(paths);
}

/** 사진을 올리고 프로필 사진 주소를 바꿉니다. */
export async function uploadPhoto(uid: string, file: File) {
  const blob = await shrink(file);
  const path = `${uid}/${Date.now()}.jpg`;
  const store = sb().storage.from(BUCKET);
  const { error } = await store.upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (error) throw error;
  const url = store.getPublicUrl(path).data.publicUrl;
  const { error: e2 } = await sb().from("profiles").update({ avatar_url: url }).eq("id", uid);
  if (e2) throw e2;
  await removeMyPhotos(uid, path).catch(() => {});
}
