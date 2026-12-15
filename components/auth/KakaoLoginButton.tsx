"use client";

import { useState } from "react";
import { useToast } from "@/components/common/Toast";
import { LOGIN_FAILED_MESSAGE, startKakaoLogin } from "@/lib/auth";

/**
 * A-01 카카오 로그인 버튼. 카카오 디자인 가이드를 따릅니다.
 * 노란 바탕 kakao(#FEE500), 검은 말풍선, 글자 검정 85%, 문구 "카카오 로그인". 높이 52, 모서리 12.
 * 카카오 색은 이 버튼에만 씁니다 (docs/디자인시스템.md 예외).
 */
export default function KakaoLoginButton({ next }: { next?: string }) {
  const [loading, setLoading] = useState(false);
  const toast = useToast();

  const onClick = async () => {
    setLoading(true);
    try {
      await startKakaoLogin(next);
    } catch {
      toast(LOGIN_FAILED_MESSAGE);
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      aria-busy={loading || undefined}
      className="flex h-[52px] w-full items-center justify-center gap-2 rounded-lg bg-kakao text-base font-semibold text-black/85 transition-opacity active:opacity-80 disabled:opacity-85"
    >
      {loading ? (
        <span aria-hidden className="size-[18px] animate-spin rounded-full border-[2.5px] border-black/20 border-t-black/85" />
      ) : (
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
          <path
            d="M12 3.5c-5.2 0-9.4 3.3-9.4 7.4 0 2.6 1.7 4.9 4.3 6.2l-1 3.8c-.1.4.3.7.6.5l4.5-3c.3 0 .7.1 1 .1 5.2 0 9.4-3.3 9.4-7.5S17.2 3.5 12 3.5z"
            fill="#000"
          />
        </svg>
      )}
      {loading ? "로그인하는 중" : "카카오 로그인"}
    </button>
  );
}
