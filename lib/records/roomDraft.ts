import type { RoomInfo } from "../roomCare";

/** 새 방에 미리 채울 값. 방을 만든 뒤에는 같은 자리에 "부를 사람"만 남겨 친구 불러오기에서 한 번 씀 */
export type Options = {
  name?: string;
  play?: number;
  time?: boolean;
  capacity?: number;
  min?: number | null;
  pref?: string;
  start?: string;
  end?: string;
  mode?: "online" | "offline" | null;
  info?: Pick<RoomInfo, "place" | "cost" | "bring">;
  /** 다음 회차: 앞 회차의 방 */
  from?: string;
  /** 친구가 아니어도 초대 알림을 보낼 수 있게 보여 줄 이름 */
  names?: Record<string, string>;
};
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
