"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {Guest} from "@/lib/roomGuests";
import { fetchDayOffs, fetchMyEvents } from "@/lib/data";
import { prefillRows, SlotMap, type EventRow } from "@/lib/schedule";
import { roomDays, type AvailRow, type BusyRow } from "@/lib/room";
import { fetchRoom, type RoomWithMembers } from "@/lib/rooms";
import { rpc, sb } from "@/lib/supabase/client";
import { addDays, today, type DateStr } from "@/lib/time";
import type { Routine } from "@/lib/schedule";

export type ChangeRequest = { id: number; user_id: string; reason: string | null; status: string; created_at: string };

export type RoomData = {
  room: RoomWithMembers;
  avail: AvailRow[];
  busy: BusyRow[];
  myEvents: EventRow[];
  myDayOffs: DateStr[];
  requests: ChangeRequest[];
};

/** 모임방 상세에 필요한 것을 한 번에 불러오고, 방·멤버·가능 시간이 바뀌면 다시 불러옵니다 */
export function useRoomData(id: string, me: string, routine: Routine | null | undefined) {
  const [data, setData] = useState<RoomData | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "gone" | "failed">("loading");
  const prefilling = useRef(false);
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  const loadOnce = useCallback(async () => {
    try {
      const room = await fetchRoom(id);
      if (!room) {
        setState("gone");
        return;
      }
      const mine = room.room_members.find((m) => m.user_id === me);
      // 예전 방식(등록은 했는데 채워지지 않은 줄)만 루틴으로 채움. 등록 전인 사람은 [내 가능 시간 제출]에서 서버가 채움
      if (mine && !mine.prefilled && mine.submitted_at && !room.confirmed_date && !prefilling.current) {
        prefilling.current = true;
        const from = room.range_start > today() ? room.range_start : today();
        const rows = from <= room.range_end ? prefillRows(routine, from, room.range_end, room.playtime_min).filter((r) => r.date <= addDays(room.range_end, 1)) : [];
        const { count } = await sb().from("availability").select("id", { count: "exact", head: true }).eq("room_id", id).eq("user_id", me);
        if (!count && rows.length) {
          await sb().from("availability").insert(rows.map((r) => ({ ...r, room_id: id, user_id: me })));
        }
        await sb().from("room_members").update({ prefilled: true }).eq("room_id", id).eq("user_id", me);
        mine.prefilled = true;
      }
      const [a, b, ev, offs, cr, guests] = await Promise.all([
        sb().from("availability").select("id,user_id,date,start_min,end_min,kind").eq("room_id", id),
        rpc<BusyRow[]>("room_busy", { p_room: id }),
        fetchMyEvents(id),
        fetchDayOffs(),
        sb().from("change_requests").select("id,user_id,reason,status,created_at").eq("room_id", id).eq("status", "pending"),
        sb().from("room_guests").select("id,slots").eq("room_id", id),
      ]);
      if (guests.error) throw guests.error;
      const guestSlots = (guests.data ?? []).flatMap((g: Pick<Guest, "id" | "slots">) =>
        (g.slots ?? []).map(s => ({...s, user_id:g.id})));
      if (a.error) throw a.error;
      setData({
        room,
        avail: [...(a.data ?? []), ...guestSlots] as AvailRow[],
        busy: b ?? [],
        myEvents: ev.filter((e) => e.meeting_room_id !== id),
        myDayOffs: offs,
        requests: (cr.data ?? []) as ChangeRequest[],
      });
      setState("ok");
    } catch (e) {
      // 방에서 나가졌거나(강퇴·삭제) 권한이 없으면 없어진 방으로 봄
      const msg = (e as { message?: string })?.message ?? "";
      setState(/not a member/.test(msg) ? "gone" : "failed");
    }
  }, [id, me, routine]);

  /** 한 번에 하나씩만 불러옴. 도는 중에 또 부르면 끝난 뒤 한 번 더 */
  const load = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return running.current;
    }
    const p = (async () => {
      do {
        again.current = false;
        await loadOnce();
      } while (again.current);
    })();
    running.current = p;
    try {
      await p;
    } finally {
      running.current = null;
    }
  }, [loadOnce]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(load, 300);
    };
    const ch = sb()
      .channel(`room-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `id=eq.${id}` }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_members", filter: `room_id=eq.${id}` }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "availability", filter: `room_id=eq.${id}` }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_guests", filter: `room_id=eq.${id}` }, soon)
      .subscribe();
    window.addEventListener("focus", soon);
    return () => {
      clearTimeout(t);
      if (timer) clearTimeout(timer);
      void sb().removeChannel(ch);
      window.removeEventListener("focus", soon);
    };
  }, [id, load]);

  return { data, state, reload: load };
}

/** 내 가능한 시간 칸 지도 (저장된 줄 그대로) */
export function myAvailMap(room: RoomWithMembers, avail: AvailRow[], me: string, kind: "free" | "start" = "free") {
  const m = new SlotMap(room.range_start, roomDays(room));
  for (const a of avail) if (a.user_id === me && (a.kind ?? "free") === kind) m.set(a.date, a.start_min, a.end_min, 1);
  return m;
}

/** 칸 지도 → 날짜별 줄로 바꿔 내 비는 시간(free) 또는 푼 칸(start)을 통째로 다시 씀 */
export async function saveMyAvail(roomId: string, me: string, map: SlotMap, kind: "free" | "start" = "free") {
  const rows: { room_id: string; user_id: string; date: DateStr; start_min: number; end_min: number; kind: "free" | "start" }[] = [];
  for (let d = 0; d < map.days; d++) {
    const date = addDays(map.base, d);
    for (const s of map.segmentsOn(date)) rows.push({ room_id: roomId, user_id: me, date, start_min: s.start, end_min: s.end, kind });
  }
  const del = await sb().from("availability").delete().eq("room_id", roomId).eq("user_id", me).eq("kind", kind);
  if (del.error) throw del.error;
  if (rows.length) {
    const ins = await sb().from("availability").insert(rows);
    if (ins.error) throw ins.error;
  }
}
