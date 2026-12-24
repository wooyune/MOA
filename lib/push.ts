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
  const { data } = await sb().auth.getSession();
  if (!data.session) return;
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
  const uid = data.session.user.id;
  const save = async (s: PushSubscription) => {
    const json = s.toJSON() as { endpoint: string; keys?: { p256dh: string; auth: string } };
    if (!json.keys) return null;
    return (await sb().from("push_subscriptions").upsert({ endpoint: json.endpoint, user_id: uid, p256dh: json.keys.p256dh, auth: json.keys.auth })).error;
  };
  const subscribe = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  sub ??= await subscribe();
  const error = await save(sub);
  // 이 기기가 앞사람 것으로 등록돼 있으면 보안 규칙(42501)에 막힘 → 풀고 새 주소로 등록. 앞사람 알림도 더 안 옴
  if (error?.code === "42501" && (await sb().auth.getSession()).data.session?.user.id === uid) {
    await sub.unsubscribe();
    await save(await subscribe());
  }
}

/**
 * 로그아웃 전에: 이 기기의 푸시 등록만 없앰(다른 기기는 그대로). 다시 로그인하면 syncPush가 새로 등록함.
 * 서버 줄을 못 지워도 브라우저 등록을 풀면 알림이 오지 않고, 남은 줄은 다음 보내기 때 서버가 지움(410).
 * 푸시가 대답하지 않아도 로그아웃이 막히지 않게 시간 제한을 둠
 */
export async function dropPush() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const drop = async () => {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    await Promise.allSettled([sb().from("push_subscriptions").delete().eq("endpoint", sub.endpoint), sub.unsubscribe()]);
  };
  await within(drop(), 3000).catch(() => {});
}

/** 권한을 묻고 허락하면 구독까지 */
export async function askPush(): Promise<NotificationPermission> {
  if (typeof Notification === "undefined") return "denied";
  const p = await Notification.requestPermission();
  if (p === "granted") await syncPush().catch(() => {});
  return p;
}

/** 정해진 시간 안에 안 끝나면 오류를 냄. 폰 브라우저에 따라 권한·구독이 대답 없이 멈추는 일이 있어요 */
class StepTimeout extends Error {}
function within<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new StepTimeout()), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

/** 내 정보 [테스트 알림 보내기]: 이 기기 구독을 맞춘 뒤 나에게 테스트 알림을 보내고, 결과를 문구로 돌려줘요.
 *  단계마다 시간 제한이 있어서 어디서 멈췄는지 문구로 알려 줘요(로딩이 끝없이 돌지 않게). */
export async function sendTestPush(): Promise<string> {
  if (!PUBLIC_KEY) return "푸시가 아직 설정되지 않았어요.";
  if (typeof Notification === "undefined" || !("serviceWorker" in navigator)) return "이 브라우저는 알림을 받을 수 없어요. 앱으로 설치해서 열어 주세요.";
  let p: NotificationPermission;
  try {
    p = Notification.permission === "default" ? await within(askPush(), 30_000) : Notification.permission;
  } catch {
    return "알림 권한 창에 대답이 없어요. 폰 설정에서 MOA(또는 브라우저) 알림을 켜고 다시 눌러 주세요.";
  }
  if (p !== "granted") return "알림 권한이 꺼져 있어요. 폰 설정에서 MOA(또는 브라우저) 알림을 켜 주세요.";
  try {
    await within(syncPush(), 15_000);
  } catch (e) {
    return e instanceof StepTimeout
      ? "이 기기를 알림 받을 곳으로 등록하지 못했어요(시간 초과). 앱을 완전히 껐다 켜고 다시 눌러 주세요."
      : "이 기기를 알림 받을 곳으로 등록하지 못했어요. 앱을 껐다 켜고 다시 눌러 주세요.";
  }
  let token: string | undefined;
  try {
    const { data } = await within(sb().auth.getSession(), 10_000);
    token = data.session?.access_token;
  } catch {
    return "로그인 정보를 확인하지 못했어요. 다시 로그인해 주세요.";
  }
  if (!token) return "다시 로그인해 주세요.";
  let res: Response;
  try {
    res = await within(fetch("/api/push/test", { method: "POST", headers: { authorization: `Bearer ${token}` } }), 20_000);
  } catch {
    return "서버가 대답하지 않아요. 잠시 뒤 다시 눌러 주세요.";
  }
  const r = (await res.json().catch(() => ({}))) as { ok?: boolean; reason?: string; sent?: number; devices?: number; errors?: { status?: number }[] };
  if (r.reason === "not configured") return "서버에 푸시 키가 없어요. 관리자에게 알려 주세요.";
  if (r.reason === "auth") return "로그인이 만료됐어요. 다시 로그인해 주세요.";
  if (!r.ok) return "보내지 못했어요. 다시 시도해주세요.";
  if (!r.devices) return "이 기기가 등록되지 않았어요. 앱을 껐다 켜고 다시 눌러 주세요.";
  if (r.sent) return "테스트 알림을 보냈어요. 안 오면 폰 설정에서 알림이 켜져 있는지 확인해 주세요.";
  const code = r.errors?.[0]?.status;
  return code === 403 || code === 404 || code === 410 ? "예전 등록이라 지웠어요. 앱을 껐다 켜고 다시 눌러 주세요." : `보내지 못했어요(${code ?? "알 수 없음"}). 관리자에게 알려 주세요.`;
}
