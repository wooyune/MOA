"use client";

import { myId, rpc, sb } from "@/lib/supabase/client";
import type { EventRow } from "@/lib/schedule";
import { addDays, type DateStr } from "@/lib/time";

const EVENT_COLS = "id,user_id,kind,title,date,start_min,end_min,repeat_days,repeat_until,exceptions,scope_room_id,meeting_room_id,meeting,color,category_id,memo,all_day,blocks_day,series_id";

const uid = myId;

/** 내 일정. roomId를 주면 그 방에서만 쓰는 일정도 같이 */
export async function fetchMyEvents(roomId?: string): Promise<EventRow[]> {
  const me = await uid();
  let q = sb().from("events").select(EVENT_COLS).eq("user_id", me);
  q = roomId ? q.or(`scope_room_id.is.null,scope_room_id.eq.${roomId}`) : q.is("scope_room_id", null);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as EventRow[];
}

export async function fetchDayOffs(): Promise<DateStr[]> {
  const me = await uid();
  const { data, error } = await sb().from("day_offs").select("date").eq("user_id", me);
  if (error) throw error;
  return (data ?? []).map((d) => d.date as DateStr);
}

export async function setDayOff(date: DateStr, on: boolean) {
  const me = await uid();
  const { error } = on
    ? await sb().from("day_offs").upsert({ user_id: me, date })
    : await sb().from("day_offs").delete().eq("user_id", me).eq("date", date);
  if (error) throw error;
}

/** 여러 날을 한 번에 종일 불가능으로 바꾸거나 풀기 */
export async function setDayOffs(dates: DateStr[], on: boolean) {
  if (!dates.length) return;
  const me = await uid();
  const { error } = on
    ? await sb().from("day_offs").upsert(dates.map((date) => ({ user_id: me, date })))
    : await sb().from("day_offs").delete().eq("user_id", me).in("date", dates);
  if (error) throw error;
}

export type EventDraft = {
  title: string;
  date: DateStr;
  start_min: number;
  end_min: number;
  repeat_days: number[] | null;
  repeat_until: DateStr | null;
  scope_room_id?: string | null;
  color?: string | null;
  category_id?: string | null;
  /** 간단한 메모 (나만 봄, 200자) */
  memo?: string | null;
  all_day?: boolean;
  blocks_day?: boolean;
  /** 반복 일정을 쪼갤 때 원래 묶음 id를 이어 줌 (없으면 DB가 자기 id로) */
  series_id?: string | null;
};

/**
 * 새 일정. `recordWork`를 주면 나의 기록에서 이 일정(반복이면 묶음 전체)의 회차가 그 작품으로 들어감
 * (L-07 기존 작품 안내 [회차 추가]). 연결이 실패해도 일정은 저장된 것이라 넘어감
 */
export async function createEvent(d: EventDraft, recordWork?: string | null) {
  const me = await uid();
  const { data, error } = await sb().from("events").insert({ ...d, user_id: me }).select("id, series_id").single();
  if (error) throw error;
  if (recordWork && data)
    await sb()
      .from("record_work_series")
      .upsert({ user_id: me, series_id: data.series_id ?? data.id, work_id: recordWork })
      .then(() => {}, () => {});
}

/**
 * 반복 "직접 설정": 고른 날마다 한 번짜리 일정. 모두 첫 일정의 series_id를 같이 써서
 * 나의 기록에서는 한 작품의 회차로 모임
 */
export async function createEvents(d: EventDraft, dates: DateStr[], recordWork?: string | null) {
  const [first, ...rest] = [...dates].sort();
  const me = await uid();
  const { data, error } = await sb().from("events").insert({ ...d, date: first, repeat_days: null, repeat_until: null, user_id: me }).select("id, series_id").single();
  if (error) throw error;
  const series = data.series_id ?? data.id;
  if (rest.length) {
    const r = await sb().from("events").insert(rest.map((date) => ({ ...d, date, repeat_days: null, repeat_until: null, series_id: series, user_id: me })));
    if (r.error) throw r.error;
  }
  if (recordWork)
    await sb()
      .from("record_work_series")
      .upsert({ user_id: me, series_id: series, work_id: recordWork })
      .then(() => {}, () => {});
}

/**
 * 일정 고치기. 반복 일정은 scope로 "이 날만"(this) / "이후 전부"(after)
 * - 이 날만: 원래 일정에서 그날을 빼고 하루짜리 일정을 새로 만듦
 * - 이후 전부: 원래 일정을 전날까지로 끊고, 그날부터 새 일정
 */
export async function updateEvent(ev: EventRow, occurrence: DateStr, d: EventDraft, scope: "all" | "this" | "after") {
  await writeEvent(ev, occurrence, d, scope);
  // 나의 기록: 한 번짜리 일정(또는 반복의 "이 날만")의 날짜를 옮기면 그 회차 기록도 같은 줄 그대로 옮김.
  // 기록을 안 쓰거나 기록이 없으면 DB가 아무것도 안 함. 실패해도 일정 저장은 끝난 것이라 넘어감
  const single = !ev.repeat_days?.length && scope === "all";
  if ((single || scope === "this") && d.date && d.date !== occurrence) {
    await rpc("records_move_occurrence", { p_series: ev.series_id ?? ev.id, p_from: occurrence, p_to: d.date })
      .then(() => import("@/lib/records/store").then((m) => m.recordsChanged()))
      .catch(() => {});
  }
}

async function writeEvent(ev: EventRow, occurrence: DateStr, d: EventDraft, scope: "all" | "this" | "after") {
  if (scope === "all" || (scope === "after" && occurrence === ev.date)) {
    const { error } = await sb().from("events").update(d).eq("id", ev.id);
    if (error) throw error;
    return;
  }
  if (scope === "this") {
    const { error } = await sb()
      .from("events")
      .update({ exceptions: [...(ev.exceptions ?? []), occurrence] })
      .eq("id", ev.id);
    if (error) throw error;
    await createEvent({ ...d, repeat_days: null, repeat_until: null, scope_room_id: ev.scope_room_id ?? null, series_id: ev.series_id ?? ev.id });
    return;
  }
  const { error } = await sb().from("events").update({ repeat_until: addDays(occurrence, -1) }).eq("id", ev.id);
  if (error) throw error;
  await createEvent({ ...d, scope_room_id: ev.scope_room_id ?? null, series_id: ev.series_id ?? ev.id });
}

export async function deleteEvent(ev: EventRow, occurrence: DateStr, scope: "all" | "this" | "after") {
  if (scope === "all" || (scope === "after" && occurrence === ev.date)) {
    const { error } = await sb().from("events").delete().eq("id", ev.id);
    if (error) throw error;
  } else if (scope === "this") {
    const { error } = await sb()
      .from("events")
      .update({ exceptions: [...(ev.exceptions ?? []), occurrence] })
      .eq("id", ev.id);
    if (error) throw error;
  } else {
    const { error } = await sb().from("events").update({ repeat_until: addDays(occurrence, -1) }).eq("id", ev.id);
    if (error) throw error;
  }
}

/** 오류를 사람이 읽을 문구로 */
export function errorText(e: unknown, fallback = "저장하지 못했어요. 다시 시도해주세요.") {
  const msg = (e as { message?: string })?.message ?? "";
  return /[가-힣]/.test(msg) ? msg : fallback;
}
