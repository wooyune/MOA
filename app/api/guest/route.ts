import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { reportFail } from "@/lib/report";
import { SUPABASE_URL } from "@/lib/supabase/env";
import { freeMaps, startOkMaps, type RoomRow, type BusyRow, type AvailRow } from "@/lib/room";
import { guestMember, slotRows, type Guest } from "@/lib/roomGuests";
import type { Recheck, RoomInfo } from "@/lib/roomCare";

type Snapshot = {
  session: string | null;
  recovery: string | null;
  me: string;
  guests: Guest[];
  room: RoomRow;
  members: { id: string; name: string; submitted: boolean; host?: boolean }[];
  busy: BusyRow[];
  avail: AvailRow[];
  /** 나에게 온 재조율 요청 (답하기 전 것만) */
  asks?: Omit<Recheck, "user_id" | "guest_id" | "created_at">[];
  info?: RoomInfo | null;
};

// 초대 링크로는 회원의 원본 일정, 계정 식별자, 인증값에 접근할 수 없다.
function publicView({ me, guests, room, members, avail, busy, recovery, asks, info }: Snapshot) {
  // 게스트도 화면에서 시간 포함/날짜만을 바꿔 볼 수 있게 늘 시간 칸으로 보냄
  const maps = freeMaps({ ...room, use_time: true }, avail, busy);
  const starts = startOkMaps(room, avail);
  const rows: AvailRow[] = [];
  const people: ReturnType<typeof guestMember>[] = members.map(({ id, name, submitted }, i) => {
    const alias = "member-" + i;
    const free = maps.get(id);
    if (submitted && free) {
      for (const slot of slotRows(free)) rows.push({ ...slot, user_id: alias });
      const ok = starts.get(id);
      if (ok) {
        for (let j = 0; j < ok.bits.length; j++) if (!free.bits[j]) ok.bits[j] = 0;
        for (const slot of slotRows(ok)) rows.push({ ...slot, user_id: alias, kind: "start" });
      }
    }
    return { ...guestMember(room.id, { id: alias, nickname: name, joined_at: "", submitted_at: submitted ? "submitted" : null }), guest: false };
  });
  for (const g of guests) {
    people.push(guestMember(room.id, g));
    for (const slot of g.slots ?? []) rows.push({ ...slot, user_id: g.id });
  }
  const host = members.findIndex((m) => m.host);
  return {
    me,
    recovery,
    // 방장은 계정 번호 대신 별칭으로만 알려 줌
    room: { ...room, host_id: host < 0 ? null : "member-" + host, room_members: people },
    avail: rows,
    asks: asks ?? [],
    info: info ?? null,
  };
}

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin || !req.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "invalid" }, 403);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    reportFail("guest", "settings", { status: 500 });
    return reply({ error: "offline" }, 503);
  }
  if (Number(req.headers.get("content-length")) > 256000) return reply({ error: "slots" }, 413);
  const input = await req.json().catch(() => null);
  const { code, action, name, slots, recovery, id, answer } = input ?? {};
  if (
    typeof code !== "string" ||
    !/^[a-zA-Z0-9_-]{8,64}$/.test(code) ||
    !["join", "recover", "read", "save", "answer", "leave", "rotate", "forget"].includes(action)
  )
    return reply({ error: "invalid" }, 400);
  const cookie = "moa-guest-" + code;
  const options = { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "strict" as const, path: "/api/guest" };
  if (action === "forget") {
    const res = reply({ left: true });
    res.cookies.set(cookie, "", { ...options, maxAge: 0 });
    return res;
  }
  if (["join", "recover"].includes(action) && (typeof name !== "string" || !/^[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9_ -]{1,16}$/.test(name.trim())))
    return reply({ error: "nickname" }, 400);
  const secret = action === "recover" ? recovery : req.cookies.get(cookie)?.value;
  if (action !== "join" && (typeof secret !== "string" || !/^[0-9a-f-]{32,36}$/.test(secret))) return reply({ error: "invalid" }, 401);
  if (action === "save" && (
    !Array.isArray(slots) || slots.length > 2000 ||
    slots.some(slot => !slot || typeof slot.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(slot.date) ||
      !Number.isInteger(slot.start_min) || !Number.isInteger(slot.end_min))
  )) return reply({ error: "slots" }, 400);
  if (action === "answer" && (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id) || !["yes", "no", "other"].includes(answer)))
    return reply({ error: "asked" }, 400);
  const db = createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  if (action === "answer") {
    const { error } = await db.rpc("guest_recheck", { p_code: code, p_secret: secret, p_id: id, p_answer: answer });
    if (error) {
      if (["invalid", "gone"].includes(error.message)) return reply({ error: error.message }, error.message === "invalid" ? 401 : 409);
      if (error.code === "P0001") return reply({ error: "asked" }, 409);
      reportFail("guest", "respond", error);
      return reply({ error: "offline" }, 503);
    }
  }
  const { data, error } = await db.rpc("guest_access", {
    p_code: code,
    p_action: action === "answer" ? "read" : action,
    p_name: typeof name === "string" ? name.trim() : null,
    p_secret: secret ?? null,
    p_slots: action === "save" ? slots : null,
  });
  if (error) {
    const reason = error.code === "23505" ? "duplicate" : error.message;
    if (["duplicate", "nickname", "invalid", "slots", "gone", "closed", "confirmed"].includes(reason))
      return reply({ error: reason }, reason === "invalid" ? 401 : 409);
    reportFail("guest", action === "read" ? "load" : "respond", error);
    return reply({ error: "offline" }, 503);
  }
  const res = reply(data.left ? { left: true } : publicView(data));
  if (data.left || data.session) res.cookies.set(cookie, data.session ?? "", { ...options, maxAge: data.left ? 0 : 60 * 60 * 24 * 90 });
  return res;
}
