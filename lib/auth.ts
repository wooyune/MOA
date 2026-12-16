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

/** 전화번호 숫자만 남김 (010-1234-5678 → 01012345678) */
export function phoneDigits(v: string) {
  return v.replace(/\D/g, "").slice(0, 11);
}
/** 입력칸 표시용 하이픈 */
export function formatPhone(v: string) {
  const d = phoneDigits(v);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
}
export const validPhone = (d: string) => /^01[016789]\d{7,8}$/.test(d);
/** 닉네임(태그 없이) + 비밀번호 로그인. 닉네임으로 내부 로그인 이메일을 찾아 씁니다 */
export async function nicknameLogin(nickname: string, password: string) {
  const { data: email, error: e1 } = await sb().rpc("login_email", { p_nick: nickname.trim() });
  if (e1) throw e1;
  if (!email) throw new Error("no_account");
  const { error } = await sb().auth.signInWithPassword({ email: email as string, password });
  if (error) throw error;
}

/** 가입: 서버 함수가 계정을 만들고 바로 로그인.
 * 결과 "ok" | "taken"(번호) | "nick_taken" | "invalid_phone" | "invalid_nick" | "invalid_password" | "invalid_answer" */
export async function phoneSignup(phone: string, nickname: string, password: string, answer: string): Promise<string> {
  const { data, error } = await sb().rpc("phone_signup", { p_phone: phoneDigits(phone), p_nick: nickname.trim(), p_password: password, p_answer: answer });
  if (error) throw error;
  if (data !== "ok") return data as string;
  await nicknameLogin(nickname, password);
  return "ok";
}

/** 본인확인 질문 (가입·비밀번호 찾기·내 정보에서 같은 문구) */
export const RECOVERY_QUESTION = "처음 해 본 게임 이름은?";

/** 비밀번호 찾기: 닉네임 + 가입한 번호 + 질문 답이 맞으면 새 비밀번호로 바꾸고 로그인.
 * 결과 "ok" | "no_account" | "no_question" | "wrong" | "locked" | "invalid_password" */
export async function resetPassword(nickname: string, phone: string, answer: string, password: string): Promise<string> {
  const { data, error } = await sb().rpc("reset_password", { p_nick: nickname.trim(), p_phone: phoneDigits(phone), p_answer: answer, p_new: password });
  if (error) throw error;
  if (data !== "ok") return data as string;
  await nicknameLogin(nickname, password);
  return "ok";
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
export const TERMS_VERSION = 2;
export const TERMS_CHANGES: string[] = ["로그인 방식이 카카오 계정에서 휴대폰 번호·비밀번호로 바뀌었어요", "받는 개인정보가 휴대폰 번호로 바뀌었어요"];
