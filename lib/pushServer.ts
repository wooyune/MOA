import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as webpush from "web-push";
import { reportFail } from "@/lib/report";
import { SUPABASE_URL } from "@/lib/supabase/env";

type Sub = { endpoint: string; p256dh: string; auth: string };
export type SendResult = { sent: number; errors: { status?: number; body?: string }[] };

/** 구독마다 보내고, 실패 이유(상태 코드·응답 앞부분)를 돌려줘요. 404·410(만료)이면 구독을 지움 */
export async function sendAll(db: SupabaseClient, subs: Sub[], payload: string): Promise<SendResult> {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:admin@moa.app", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const out: SendResult = { sent: 0, errors: [] };
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, urgency: "high" });
        out.sent++;
      } catch (e) {
        const err = e as { statusCode?: number; body?: string; message?: string };
        out.errors.push({ status: err.statusCode, body: String(err.body ?? err.message ?? "").slice(0, 160) });
        reportFail("push", "send", { status: err.statusCode });
        // 만료(404·410), 또는 지금 키와 안 맞는 예전 구독(403)이면 지워요. 앱을 다시 열면 새로 구독돼요
        if (err.statusCode === 404 || err.statusCode === 410 || err.statusCode === 403) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      }
    }),
  );
  return out;
}

export function pushReady() {
  return !!(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
}

/** 내 정보 [테스트 알림 보내기]: 로그인한 사람의 기기에만 보내요 */
export async function sendTest(token: string): Promise<SendResult & { ok: boolean; reason?: string; devices: number }> {
  if (!pushReady()) return { ok: false, reason: "not configured", sent: 0, errors: [], devices: 0 };
  const db = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data } = await db.auth.getUser(token);
  if (!data.user) return { ok: false, reason: "auth", sent: 0, errors: [], devices: 0 };
  const { data: subs } = await db.from("push_subscriptions").select("endpoint,p256dh,auth").eq("user_id", data.user.id);
  if (!subs?.length) return { ok: true, sent: 0, errors: [], devices: 0 };
  const r = await sendAll(db, subs, JSON.stringify({ title: "MOA · 테스트 알림", body: "알림이 잘 와요!", url: "/me", tag: "moa-test" }));
  return { ok: true, devices: subs.length, ...r };
}

