"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {Guest} from "@/lib/roomGuests";
import { roomMode, type HomeAvail, type Keep } from "@/lib/avail";
import { fetchMyEvents } from "@/lib/data";
import type { EventRow } from "@/lib/schedule";
import { rowsMap, type AvailRow, type BusyRow } from "@/lib/room";
import type { Episode, Recheck, RoomInfo } from "@/lib/roomCare";
import type { DaysSource } from "@/lib/roomDays";
import { fetchRoom, type RoomWithMembers } from "@/lib/rooms";
import { reportFail } from "@/lib/report";
import { rpc, sb } from "@/lib/supabase/client";
import type { DateStr } from "@/lib/time";

export type ChangeRequest = { id: number; user_id: string; reason: string | null; status: string; created_at: string };

/** 이 방 응답의 날짜별 상태. pinned = 이 방에서 직접 고친 날, keep = 가능한 시간에 포함한 내 일정 */
export type ResponseDay = { date: DateStr; pinned: boolean; state: "open" | "off" | "unset"; keep: Keep[] };

export type RoomData = {
  room: RoomWithMembers;
  avail: AvailRow[];
  busy: BusyRow[];
  myEvents: EventRow[];
  /** 이 방의 응답에서 불가능인 날 (홈이 아니라 이 방에 저장된 값) */
  myDayOffs: DateStr[];
  myDays: ResponseDay[];
  /** 지금 내 개인 일정 자동 반영 설정 (이 방에서 새로 고치는 날에 적용됨) */
  myApply: boolean;
  requests: ChangeRequest[];
  /** 재조율 요청. 방장은 보낸 것 전부, 멤버는 나에게 온 것만 */
  rechecks: Recheck[];
  info: RoomInfo | null;
  /** 연속 모임이면 내가 들어가 있는 회차들 (이 방 포함) */
  episodes: Episode[];
  /** 확정된 이 모임이 내 캘린더에 있는지. 확정된 뒤에 들어온 회원은 없음 */
  inCalendar: boolean;
};

/** 모임방 상세에 필요한 것을 한 번에 불러오고, 방·멤버·가능 시간이 바뀌면 다시 불러옵니다 */
export function useRoomData(id: string, me: string, applyEvents: boolean) {
  const [data, setData] = useState<RoomData | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "gone" | "failed">("loading");
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  const loadOnce = useCallback(async () => {
    try {
      const room = await fetchRoom(id);
      if (!room) {
        setState("gone");
        return;
      }
      const [a, b, ev, days, cr, guests, ask, info, eps] = await Promise.all([
        sb().from("availability").select("id,user_id,date,start_min,end_min,kind").eq("room_id", id),
        rpc<BusyRow[]>("room_busy", { p_room: id }),
        fetchMyEvents(id),
        sb().from("response_days").select("date,pinned,state,keep").eq("room_id", id).eq("user_id", me).order("date"),
        sb().from("change_requests").select("id,user_id,reason,status,created_at").eq("room_id", id).eq("status", "pending"),
        sb().from("room_guests").select("id,slots").eq("room_id", id),
        // 아래 셋은 못 불러와도 방은 그대로 보여 줌
        sb().from("recheck_requests").select("id,user_id,guest_id,date,start_min,playtime_min,status,created_at").eq("room_id", id).order("created_at"),
        sb().from("room_info").select("place,links,cost,bring,notice").eq("room_id", id).maybeSingle(),
        room.series_id ? sb().from("rooms").select("id,name,episode,confirmed_date,ended_at,host_id").eq("series_id", room.series_id).order("episode") : null,
      ]);
      if (guests.error) throw guests.error;
      if (days.error) throw days.error;
      const myDays = (days.data ?? []) as ResponseDay[];
      const guestSlots = (guests.data ?? []).flatMap((g: Pick<Guest, "id" | "slots">) =>
        (g.slots ?? []).map(s => ({...s, user_id:g.id})));
      if (a.error) throw a.error;
      setData({
        room,
        avail: [...(a.data ?? []), ...guestSlots] as AvailRow[],
        busy: b ?? [],
        myEvents: ev.filter((e) => e.meeting_room_id !== id),
        myDayOffs: myDays.filter((d) => d.state === "off").map((d) => d.date),
        myDays,
        myApply: applyEvents,
        requests: (cr.data ?? []) as ChangeRequest[],
        rechecks: (ask.data ?? []) as Recheck[],
        info: (info.data ?? null) as RoomInfo | null,
        episodes: (eps?.data ?? []) as Episode[],
        inCalendar: ev.some((e) => e.meeting_room_id === id),
      });
      setState("ok");
    } catch (e) {
      // 방에서 나가졌거나(강퇴·삭제) 권한이 없으면 없어진 방으로 봄
      const msg = (e as { message?: string })?.message ?? "";
      const gone = /not a member/.test(msg);
      if (!gone) reportFail("room", "load", e);
      setState(gone ? "gone" : "failed");
    }
  }, [id, me, applyEvents]);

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
      .on("postgres_changes", { event: "*", schema: "public", table: "recheck_requests", filter: `room_id=eq.${id}` }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_info", filter: `room_id=eq.${id}` }, soon)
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
export const myAvailMap = (room: RoomWithMembers, avail: AvailRow[], me: string, kind: "free" | "start" = "free") => rowsMap(room, avail.filter((a) => a.user_id === me), kind);

/** [내 응답] 계산에 쓰는 값 */
export function daysSource(data: RoomData, me: string, home: HomeAvail | null): DaysSource {
  const mine = data.room.room_members.find((m) => m.user_id === me);
  return {
    room: data.room,
    me,
    avail: data.avail.filter((a) => a.user_id === me),
    busy: data.busy.find((b) => b.user_id === me),
    events: data.myEvents,
    days: data.myDays,
    submitted: !!mine?.submitted_at,
    guest: !!mine?.guest,
    applyEvents: data.myApply,
    mode: roomMode(data.room),
    home,
  };
}
