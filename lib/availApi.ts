"use client";

import { fetchDayOffs } from "@/lib/data";
import { myId, rpc, sb } from "@/lib/supabase/client";
import type { AvailDay, AvailKind, HomeAvail, Keep, ModeTarget } from "@/lib/avail";
import type { DateStr } from "@/lib/time";

/** 홈에서 직접 정한 날들. 평소 시간과 자동 반영은 useSession의 settings에 있음 */
export async function fetchAvail(): Promise<Pick<HomeAvail, "days" | "offs">> {
  const me = await myId();
  const [days, offs] = await Promise.all([sb().from("avail_days").select("date,mode,kind,start_min,end_min,keep").eq("user_id", me), fetchDayOffs()]);
  if (days.error) throw days.error;
  return { days: (days.data ?? []) as AvailDay[], offs };
}

/** 홈에서 하루 또는 여러 날 바꾸기. base = 기본 설정으로 복원. 돌려준 값으로 되돌릴 수 있음 */
export const setHomeDays = (days: DateStr[], mode: ModeTarget, kind: AvailKind | "base", time: { start: number; end: number } | null = null, keep: Keep[] = []) =>
  rpc<string>("set_home_days", { p_days: days, p_mode: mode, p_kind: kind, p_start: time?.start ?? null, p_end: time?.end ?? null, p_keep: keep });

/** 홈을 따라가지 않는 응답에 이번 변경만 한 번 반영 */
export const applyHomeDays = (days: DateStr[], rooms: string[]) => rpc<string>("apply_home_days", { p_days: days, p_rooms: rooms });

/** 모임방에서 고치기: 그 방만, 고친 날로 표시 */
export const saveRoomDays = (room: string, days: DateStr[], kind: AvailKind, time: { start: number; end: number } | null = null, keep: Keep[] = []) =>
  rpc<string>("save_room_days", { p_room: room, p_days: days, p_kind: kind, p_start: time?.start ?? null, p_end: time?.end ?? null, p_keep: keep });

/** 추천 후보 [안 돼요] */
export const declineRoomTime = (room: string, date: DateStr, start: number) => rpc<string>("decline_room_time", { p_room: room, p_date: date, p_start: start });

/** 홈 기준으로 되돌리기. days가 null이면 응답 전체를 홈에 다시 연결(직접 고친 날은 pinned일 때만) */
export const restoreRoomDays = (room: string, days: DateStr[] | null, pinned = false) => rpc<string | null>("restore_room_days", { p_room: room, p_days: days, p_pinned: pinned });

export const undoChange = (id: string) => rpc<void>("undo_avail_change", { p_id: id });

/** 자동 반영을 바꾸면 달라질 수 있는 방. follows=false면 이미 낸 응답이라 그대로 */
export type ApplyPreview = { room_id: string; name: string; follows: boolean; days: number; pinned: number };
export const previewApplyEvents = () => rpc<ApplyPreview[]>("preview_apply_events");

/** 내 응답 수정: 바꾼 날을 한 번에 저장(처음이면 제출까지). rev가 다르면 다른 기기에서 먼저 바꾼 것 */
export const saveRoomResponse = (room: string, items: unknown[], rev: number) => rpc<{ change: string | null; rev: number }>("save_room_response", { p_room: room, p_items: items, p_rev: rev });
export const isConflict = (e: unknown) => (e as { code?: string })?.code === "P0409";

/** 개편 전 응답을 홈 가능일과 연결하기. 돌려준 값으로 바로 되돌릴 수 있음 */
export const linkRoomHome = (room: string) => rpc<string>("link_room_home", { p_room: room });
export const undoLink = (id: string) => rpc<void>("undo_link", { p_id: id });

/** 응답 전인 회원에게 알림. 사람마다 하루 한 번, 보낸 수를 돌려줌 */
export const askResponse = (room: string) => rpc<number>("ask_response", { p_room: room });
/** start가 null이면 날짜만 확정(시간은 나중에) */
export const confirmRoom = (room: string, date: DateStr, start: number | null, direct = false) =>
  rpc<void>("confirm_room", { p_room: room, p_date: date, p_start: start ?? 0, p_date_only: start === null, ...(direct ? { p_direct: true } : {}) });
