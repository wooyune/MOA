"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";

let client: SupabaseClient | null = null;

/** 브라우저용 Supabase. 로그인 정보는 쿠키에 저장돼 proxy와 같이 씁니다. */
export function sb(): SupabaseClient {
  if (!client) client = createBrowserClient(SUPABASE_URL, SUPABASE_KEY);
  return client;
}

/** RPC를 부르고 오류면 던집니다 */
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb().rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/**
 * 내 id. 브라우저에 저장된 로그인 정보에서 읽어 네트워크를 타지 않음(getUser는 요청마다 인증 서버를 부름, 서울에서 약 1초).
 * 권한은 서버 RLS가 토큰으로 다시 확인하니 여기서는 id만 알면 됨. 로그인 확인은 앱을 열 때 session.tsx가 getUser로 한 번 함
 */
export async function myId(): Promise<string> {
  const { data } = await sb().auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("로그인이 필요해요");
  return id;
}
