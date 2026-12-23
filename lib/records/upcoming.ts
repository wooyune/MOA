"use client";

// 예정·진행 중 (저장하지 않고 원본 일정에서 바로 계산. 계획 문서 4.3)
import { fetchMyEvents } from "@/lib/data";
import { occursOn, type EventRow } from "@/lib/schedule";
import { sb } from "@/lib/supabase/client";
import { addDays, parseDate, today, type DateStr } from "@/lib/time";
import type { RecordsBundle } from "./types";

export type UpcomingItem = {
  key: string;
  title: string;
  date: DateStr;
  start_min: number | null;
  end_min: number | null;
  collectionId: string;
  ongoing: boolean;
  roomId: string | null;
};

const at = (d: DateStr, min: number) => parseDate(d).getTime() + min * 60000;

/** 연결된 카테고리의 앞으로 days일 안 일정 + 확정 모임 (끝나지 않은 것, 날짜순) */
export async function fetchUpcoming(b: RecordsBundle, userId: string, days = 90): Promise<UpcomingItem[]> {
  const [events, rm] = await Promise.all([
    fetchMyEvents(),
    sb().from("room_members").select("room_id,category_id").eq("user_id", userId).not("category_id", "is", null),
  ]);
  if (rm.error) throw rm.error;
  return upcomingFrom(b, events, (rm.data ?? []) as { room_id: string; category_id: string }[], days);
}

export function upcomingFrom(b: RecordsBundle, events: EventRow[], meetingCats: { room_id: string; category_id: string }[], days = 90, now = Date.now()): UpcomingItem[] {
  const linkOf = new Map(b.links.map((l) => [l.category_id, l]));
  const def = b.collections.find((c) => c.link_default);
  const roomCat = new Map(meetingCats.map((m) => [m.room_id, m.category_id]));
  const t = today();
  const out: UpcomingItem[] = [];
  for (const ev of events) {
    let coll: string | undefined;
    if (ev.kind === "meeting") {
      const cat = ev.meeting_room_id ? roomCat.get(ev.meeting_room_id) : undefined;
      coll = cat ? linkOf.get(cat)?.collection_id : undefined;
    } else if (!ev.scope_room_id) {
      coll = ev.category_id ? linkOf.get(ev.category_id)?.collection_id : def?.id;
    }
    if (!coll) continue;
    // 기간 일정은 시작 날짜가 지났어도 끝날 때까지 진행 중 한 건
    if (ev.period_end_min) {
      const start = at(ev.date, ev.start_min);
      if (at(ev.date, ev.period_end_min) > now && ev.date <= addDays(t, days))
        out.push({ key: `e:${ev.series_id ?? ev.id}:${ev.date}`, title: ev.title ?? "", date: ev.date, start_min: null, end_min: null, collectionId: coll, ongoing: start <= now, roomId: null });
      continue;
    }
    // 어제 시작해 자정을 넘긴 일정도 진행 중일 수 있음
    for (let d = addDays(t, -1); d <= addDays(t, days); d = addDays(d, 1)) {
      if (!occursOn(ev, d)) continue;
      const end = at(d, ev.end_min);
      if (end <= now) continue;
      const start = at(d, ev.start_min);
      const title = ev.kind === "meeting" ? (ev.meeting?.game ?? ev.title ?? "모임") : (ev.title ?? "");
      out.push({
        key: `${ev.kind === "meeting" ? "m" : "e"}:${ev.series_id ?? ev.id}:${d}`,
        title,
        date: d,
        start_min: ev.all_day ? null : ev.start_min,
        end_min: ev.all_day ? null : ev.end_min,
        collectionId: coll,
        ongoing: start <= now,
        roomId: ev.meeting_room_id ?? null,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.start_min ?? -1) - (b.start_min ?? -1));
}

