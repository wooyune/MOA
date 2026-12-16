"use client";

import { sb } from "@/lib/supabase/client";

// 웹 푸시 구독. 공개 키(VAPID public)가 없으면 아무것도 하지 않습니다 (푸시 없이 알림창만 씀).
const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const sameKey = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** 알림 권한이 있으면 서비스 워커를 등록하고 구독을 저장합니다 */
export async function syncPush() {
  if (!PUBLIC_KEY || typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
  if (Notification.permission !== "granted") return;
  const { data } = await sb().auth.getUser();
  if (!data.user) return;
  const reg = await navigator.serviceWorker.register("/sw.js");
  const key = urlBase64ToUint8Array(PUBLIC_KEY);
  let sub = await reg.pushManager.getSubscription();
  // 예전 키로 만든 구독이면 서버가 보낼 수 없어서(403) 지우고 지금 키로 다시 구독해요
  const old = sub?.options.applicationServerKey;
  if (sub && old && !sameKey(new Uint8Array(old), key)) {
    await sb().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const json = sub.toJSON() as { endpoint: string; keys?: { p256dh: string; auth: string } };
  if (!json.keys) return;
  await sb().from("push_subscriptions").upsert({ endpoint: json.endpoint, user_id: data.user.id, p256dh: json.keys.p256dh, auth: json.keys.auth });
}

/** 권한을 묻고 허락하면 구독까지 */
export async function askPush(): Promise<NotificationPermission> {
  if (typeof Notification === "undefined") return "denied";
  const p = await Notification.requestPermission();
  if (p === "granted") await syncPush().catch(() => {});
  return p;
}

/** 내 정보 [테스트 알림 보내기]: 이 기기 구독을 맞춘 뒤 나에게 테스트 알림을 보내고, 결과를 문구로 돌려줘요 */
export async function sendTestPush(): Promise<string> {
  if (!PUBLIC_KEY) return "푸시가 아직 설정되지 않았어요.";
  if (typeof Notification === "undefined" || !("serviceWorker" in navigator)) return "이 브라우저는 알림을 받을 수 없어요. 앱으로 설치해서 열어 주세요.";
  const p = Notification.permission === "default" ? await askPush() : Notification.permission;
  if (p !== "granted") return "알림 권한이 꺼져 있어요. 폰 설정에서 MOA(또는 브라우저) 알림을 켜 주세요.";
  await syncPush();
  const { data } = await sb().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return "다시 로그인해 주세요.";
  const res = await fetch("/api/push/test", { method: "POST", headers: { authorization: `Bearer ${token}` } });
  const r = (await res.json().catch(() => ({}))) as { ok?: boolean; reason?: string; sent?: number; devices?: number; errors?: { status?: number }[] };
  if (r.reason === "not configured") return "서버에 푸시 키가 없어요. 관리자에게 알려 주세요.";
  if (!r.ok) return "보내지 못했어요. 다시 시도해주세요.";
  if (!r.devices) return "이 기기가 등록되지 않았어요. 앱을 껐다 켜고 다시 눌러 주세요.";
  if (r.sent) return "테스트 알림을 보냈어요. 안 오면 폰 설정에서 알림이 켜져 있는지 확인해 주세요.";
  const code = r.errors?.[0]?.status;
  return code === 403 ? "예전 등록이라 지웠어요. 앱을 껐다 켜고 다시 눌러 주세요." : `보내지 못했어요(${code ?? "알 수 없음"}). 관리자에게 알려 주세요.`;
}
