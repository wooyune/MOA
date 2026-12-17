import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

// Vercel Cron이 하루 한 번 부릅니다(vercel.json). Supabase 무료 플랜의 "7일 안 쓰면 멈춤"을 막아요.
// GitHub Actions 예약 실행은 저장소에 60일 동안 커밋이 없으면 꺼지지만, Vercel Cron은 그런 제한이 없어요.
// Vercel 환경 변수에 CRON_SECRET을 넣으면 Vercel이 그 값을 Authorization 헤더로 보내고, 다른 사람은 못 부릅니다.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("unauthorized", { status: 401 });
  }

  // 공개 키(sb_publishable_)는 JWT가 아니라 Authorization에 넣으면 401이 나요. apikey 헤더만 보냅니다.
  const headers = { apikey: SUPABASE_KEY };
  // 인증 서버와 DB(REST)를 한 번씩 부름. DB는 비로그인도 부를 수 있는 읽기 전용 함수(닉네임 확인)로.
  const [auth, db] = await Promise.all([
    fetch(`${SUPABASE_URL}/auth/v1/health`, { headers, cache: "no-store" }),
    fetch(`${SUPABASE_URL}/rest/v1/rpc/nickname_available`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ p_nick: "keepalive" }),
      cache: "no-store",
    }),
  ]);

  const ok = auth.ok && db.ok;
  return Response.json({ ok, auth: auth.status, db: db.status }, { status: ok ? 200 : 502 });
}
