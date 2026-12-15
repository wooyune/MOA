"use client";

import { useState, useSyncExternalStore } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";

type Env = "none" | "ios" | "android";
const KEY = "moa:inapp-banner-dismissed";

function readEnv(): Env {
  const ua = navigator.userAgent;
  if (!/KAKAOTALK/i.test(ua) || sessionStorage.getItem(KEY)) return "none";
  return /iPhone|iPad|iPod/.test(ua) ? "ios" : "android";
}
const noop = () => () => {};

function openOutside(env: Env) {
  const url = window.location.href;
  if (env === "ios") {
    // 카카오톡이 제공하는 바깥 브라우저 열기 주소
    window.location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
  } else {
    const { host, pathname, search } = window.location;
    window.location.href = `intent://${host}${pathname}${search}#Intent;scheme=https;package=com.android.chrome;end`;
  }
}

/** A-01 ⑥ 카카오톡 안 브라우저로 열었을 때 위쪽 띠. 로그인은 막지 않습니다. */
export default function InAppBrowserBanner() {
  const env = useSyncExternalStore(noop, readEnv, () => "none" as Env);
  const [closed, setClosed] = useState(false);
  if (env === "none" || closed) return null;

  const ios = env === "ios";
  const close = () => {
    sessionStorage.setItem(KEY, "1");
    setClosed(true);
  };

  return (
    <div role="region" aria-label="브라우저 안내" className="flex items-center gap-2.5 rounded-xl bg-lime py-3 pl-3.5 pr-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{ios ? "Safari로 열면 알림을 받을 수 있어요" : "브라우저로 열면 알림을 받을 수 있어요"}</p>
        <p className="mt-0.5 text-caption font-normal text-sub">
          {ios ? "카카오톡 안에서는 홈 화면에 추가할 수 없어요" : "카카오톡 안에서는 알림이 오지 않아요"}
        </p>
      </div>
      <Button size="sm" onClick={() => openOutside(env)} className="whitespace-nowrap">
        {ios ? "Safari로 열기" : "Chrome으로 열기"}
      </Button>
      <button type="button" onClick={close} aria-label="띠 닫기" className="flex size-7 items-center justify-center text-sub">
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}
