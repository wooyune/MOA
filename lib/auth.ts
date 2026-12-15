/**
 * 카카오 로그인 시작 (A-01).
 * TODO(Supabase 연결): supabase.auth.signInWithOAuth({ provider: "kakao", options: { redirectTo } })
 * 돌아오는 주소에서 실패·취소면 /login?error=login 으로 보냅니다.
 * `next`는 초대 링크처럼 로그인 뒤 돌아갈 곳입니다.
 */
export async function startKakaoLogin(next?: string): Promise<void> {
  void next;
  throw new Error("Supabase 카카오 로그인이 아직 연결되지 않았어요");
}

/** 로그인 실패 토스트 문구 (기능 정의서 A-01 예외) */
export const LOGIN_FAILED_MESSAGE = "로그인하지 못했어요. 다시 시도해주세요.";
