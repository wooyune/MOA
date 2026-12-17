// 새 방을 만든 뒤 해당 방에서 한 번만 후보를 복원한다. 실제 초대는 초대 화면에서 확인한다.
type Draft = { ids: string[]; game: string; expires: number };
const key = (uid: string, id: string) => "moa:play-room:" + uid + ":" + id;
export function stage(uid: string, id: string, ids: string[], game = "") {
  sessionStorage.setItem(key(uid, id), JSON.stringify({ ids, game, expires: Date.now() + 600000 }));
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
