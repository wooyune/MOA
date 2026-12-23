// 새 방을 만든 뒤 해당 방에서 한 번만 후보를 복원한다. 실제 초대는 초대 화면에서 확인한다.
type Options = { play?: number; time?: boolean; capacity?: number; pref?: string; start?: string; end?: string; mode?: "online" | "offline" | null };
type Draft = Options & { ids: string[]; game: string; expires: number };
const key = (uid: string, id: string) => "moa:play-room:" + uid + ":" + id;
export function stage(uid: string, id: string, ids: string[], game = "", options: Options = {}) {
  sessionStorage.setItem(key(uid, id), JSON.stringify({ ...options, ids, game, expires: Date.now() + 600000 }));
}
export function draft(uid: string, id: string, consume = false): Draft | null {
  try {
    const k = key(uid, id);
    const data = JSON.parse(sessionStorage.getItem(k) ?? "null");
    if (consume || data?.expires < Date.now()) sessionStorage.removeItem(k);
    return data?.expires > Date.now() && Array.isArray(data.ids) ? data : null;
  } catch {
    return null;
  }
}

/** 초대는 생성 후 친구 불러오기에서 직접 확인한다. */
export function nextRoom(uid: string, ids: string[], game = "", options: Options = {}) {
  const token = crypto.randomUUID();
  stage(uid, token, ids, game, options);
  return "/rooms/new?draft=" + token;
}
