"use client";

import { sb } from "@/lib/supabase/client";

const NEXT_KEY = "moa:next";

/** 로그인·가입이 끝나고 돌아갈 곳(초대 링크 등)을 기억합니다 */
export function rememberNext(next?: string | null) {
  if (next && next.startsWith("/") && !next.startsWith("//")) sessionStorage.setItem(NEXT_KEY, next);
}
export function takeNext(): string {
  const v = sessionStorage.getItem(NEXT_KEY);
  sessionStorage.removeItem(NEXT_KEY);
  return v ?? "/";
}

/** 카카오 로그인 시작 (A-01). 실패·취소면 /auth/callback 이 /login?error=login 으로 보냅니다. */
export async function startKakaoLogin(next?: string): Promise<void> {
  rememberNext(next);
  const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next ?? "/")}`;
  const { error } = await sb().auth.signInWithOAuth({
    provider: "kakao",
    // 이메일·전화번호는 받지 않습니다 (기획서: 최소 정보)
    options: { redirectTo, scopes: "profile_nickname profile_image" },
  });
  if (error) throw error;
}

/** 베타 테스트용 이메일 로그인 (NEXT_PUBLIC_TEST_LOGIN=1 일 때만 화면에 보임) */
export async function testLogin(email: string, password: string) {
  const { error } = await sb().auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signOut() {
  await sb().auth.signOut();
}

/** 로그인 실패 토스트 문구 (기능 정의서 A-01 예외) */
export const LOGIN_FAILED_MESSAGE = "로그인하지 못했어요. 다시 시도해주세요.";

/** 지금 약관 버전. 약관이 바뀌면 올리고 CHANGES에 바뀐 점을 적습니다 (A-02 재동의) */
export const TERMS_VERSION = 1;
export const TERMS_CHANGES: string[] = [];
