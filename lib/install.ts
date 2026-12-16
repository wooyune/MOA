"use client";

/**
 * 앱 설치(홈 화면에 추가).
 * 안드로이드·PC 크롬은 beforeinstallprompt를 받아 두었다가 [앱 다운로드]에서 설치 창을 띄웁니다.
 * 아이폰 사파리는 코드로 설치 창을 띄울 수 없어서 "공유 → 홈 화면에 추가" 안내를 보여 줍니다.
 */
type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: PromptEvent | null = null;
let installed = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function startInstallCapture() {
  if (typeof window === "undefined") return;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as PromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
  // 설치 조건(서비스 워커)과 푸시에 같이 씀
  if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
}

export function subscribeInstall(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}

export type InstallState = "app" | "prompt" | "ios" | "manual";

/** 지금 할 수 있는 설치 방법 */
export function installState(): InstallState {
  if (typeof window === "undefined") return "manual";
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone || installed) return "app";
  if (deferred) return "prompt";
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "manual";
}

/** 설치 창 띄우기. 설치하면 true */
export async function promptInstall() {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  emit();
  return outcome === "accepted";
}
