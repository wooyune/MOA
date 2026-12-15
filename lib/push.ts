"use client";

import { sb } from "@/lib/supabase/client";

// 웹 푸시 구독. 공개 키(VAPID public)가 없으면 아무것도 하지 않습니다 (푸시 없이 알림창만 씀).
const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** 알림 권한이 있으면 서비스 워커를 등록하고 구독을 저장합니다 */
export async function syncPush() {
  if (!PUBLIC_KEY || typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
  if (Notification.permission !== "granted") return;
  const { data } = await sb().auth.getUser();
  if (!data.user) return;
  const reg = await navigator.serviceWorker.register("/sw.js");
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(PUBLIC_KEY) }));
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
