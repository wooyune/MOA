import { createClient } from "@supabase/supabase-js";
import { sendAll } from "@/lib/pushServer";
import { SUPABASE_URL } from "@/lib/supabase/env";

// 알림이 생기면 DB(dispatch_push)가 이 주소로 { id }를 보냅니다. 알림 설정에서 끈 종류는 보내지 않아요.
// 필요한 환경 변수: SUPABASE_SERVICE_ROLE_KEY, PUSH_SECRET, VAPID_PRIVATE_KEY, NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_SUBJECT(선택)

const KEY_OF: Record<string, string> = {
  confirmed: "confirm",
  confirm_canceled: "confirm",
  reminder: "reminder",
  all_submitted: "all_submitted",
  change_request: "change",
  change_kept: "change",
  submit_reminder: "submit_reminder",
  room_invite: "room_invite",
  member_left: "room_news",
  became_host: "room_news",
  deadline_member: "room_news",
  deadline_host: "room_news",
  record_request: "record_request",
  friend_request: "friend_request",
  offline_routine: "offline_routine",
  recheck_request: "recheck",
  recheck_answer: "recheck",
  room_info: "room_news",
  next_room: "room_invite",
  feedback_reply: "feedback_reply",
};

const LABEL: Record<string, string> = {
  confirmed: "모임 확정",
  confirm_canceled: "확정 취소",
  reminder: "모임 알림",
  all_submitted: "후보가 나왔어요",
  change_request: "변경 요청",
  change_kept: "변경 요청 결과",
  submit_reminder: "가능 시간 제출 요청",
  room_invite: "새 모임 초대",
  member_left: "멤버 나감",
  became_host: "방장이 됨",
  deadline_member: "협의 기간 끝",
  deadline_host: "2주 지남",
  record_request: "기록 요청",
  friend_request: "친구 요청",
  offline_routine: "오프라인 시간 등록",
  recheck_request: "이때 되나요?",
  recheck_answer: "다시 물은 일정의 답",
  room_info: "모임 안내",
  next_room: "다음 모임 초대",
  feedback_reply: "의견 답변",
};

type Noti = { id: number; user_id: string; type: string; room_id: string | null; data: Record<string, unknown> };

function body(n: Noti): string {
  const actor = (n.data.actor_name as string) ?? "누군가";
  switch (n.type) {
    case "confirmed":
      return n.data.changed ? "확정된 일정이 바뀌었어요. 확인해 보세요." : "모임이 확정됐어요. 일정을 확인해 보세요.";
    case "confirm_canceled":
      return "확정이 취소됐어요. 다시 일정을 맞춰요.";
    case "reminder":
      return n.data.date_only ? "오늘 모임이 있어요." : "30분 뒤에 시작해요.";
    case "all_submitted":
      return "모두 모였어요. 후보를 확인해 보세요.";
    case "change_request":
      return `${actor}님이 시간 변경을 요청했어요.`;
    case "change_kept":
      return "방장이 일정을 유지하기로 했어요.";
    case "submit_reminder":
      return "아직 가능 시간을 제출하지 않았어요.";
    case "room_invite":
      return `${actor}님이 모임에 초대했어요.`;
    case "offline_routine":
      return "오프라인 평소 플레이 가능 시간을 등록해 주세요.";
    case "recheck_request":
      return `${actor}님이 되는지 다시 묻는 날이 있어요. 열어서 답해 주세요.`;
    case "recheck_answer":
      return n.data.ready ? "답이 왔어요. 이제 모두 되는 시간이에요." : `${actor}님이 답했어요.`;
    case "room_info":
      return "모임 안내가 바뀌었어요. 확인해 주세요.";
    case "next_room":
      return `${actor}님이 다음 모임에 함께하자고 해요.`;
    case "member_left":
      return `${actor}님이 모임방을 나갔어요.`;
    case "became_host":
      return "모임방의 방장이 됐어요.";
    case "deadline_member":
      return "협의 기간이 끝났어요. 방을 열어 후보를 확인해 주세요.";
    case "deadline_host":
      return "만든 지 2주가 지났어요. 모임을 유지할까요?";
    case "record_request":
      return "새 요청이 도착했어요. 요청함에서 확인해 주세요.";
    case "friend_request":
      return `${actor}님이 친구 요청을 보냈어요.`;
    case "feedback_reply":
      return "보낸 의견에 답변이 왔어요.";
    default:
      return "새 알림이 있어요.";
  }
}

export async function POST(req: Request) {
  const secret = process.env.PUSH_SECRET;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!secret || !service || !priv || !pub) return Response.json({ ok: false, reason: "not configured" }, { status: 503 });
  if (req.headers.get("x-push-secret") !== secret) return Response.json({ ok: false }, { status: 401 });

  const { id } = (await req.json().catch(() => ({}))) as { id?: number };
  if (!id) return Response.json({ ok: false }, { status: 400 });

  const db = createClient(SUPABASE_URL, service, { auth: { persistSession: false } });
  const { data: n } = await db.from("notifications").select("id,user_id,type,room_id,data").eq("id", id).maybeSingle<Noti>();
  if (!n) return Response.json({ ok: true, sent: 0 });

  const { data: settings } = await db.from("user_settings").select("notify").eq("user_id", n.user_id).maybeSingle<{ notify: Record<string, boolean> }>();
  const key = KEY_OF[n.type];
  if (key && settings?.notify?.[key] === false) return Response.json({ ok: true, sent: 0, muted: true });

  const { data: subs } = await db.from("push_subscriptions").select("endpoint,p256dh,auth").eq("user_id", n.user_id);
  if (!subs?.length) return Response.json({ ok: true, sent: 0 });

  const room = (n.data.room_name as string) ?? "";
  const payload = JSON.stringify({
    title: room ? `${room} · ${LABEL[n.type] ?? "알림"}` : `MOA · ${LABEL[n.type] ?? "알림"}`,
    body: body(n),
    url: n.type === "record_request" ? "/records?inbox=1" : n.type === "friend_request" ? "/friends" : n.type === "feedback_reply" ? "/feedback?tab=mine" : n.type === "next_room" && typeof n.data.code === "string" ? `/invite/${n.data.code}` : n.room_id ? `/rooms/${n.room_id}` : "/notifications",
    tag: `moa-${n.id}`,
  });

  const r = await sendAll(db, subs, payload);
  return Response.json({ ok: true, ...r });
}
