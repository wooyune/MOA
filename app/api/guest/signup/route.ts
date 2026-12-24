import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { SUPABASE_URL } from "@/lib/supabase/env";
import { serverClient } from "@/lib/supabase/server";

/**
 * 가입하며 처음 동의한 직후 한 번: 이 브라우저의 게스트 참여가 가입으로 이어졌다고 표시(이용 통계).
 * 게스트 쿠키는 이 경로에서만 읽을 수 있음. 누가 가입했는지는 남기지 않고, 무슨 일이 있어도 204.
 */
export async function POST(req: NextRequest) {
  const done = new NextResponse(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || req.headers.get("origin") !== req.nextUrl.origin) return done;
  const secrets = req.cookies
    .getAll()
    .filter((c) => c.name.startsWith("moa-guest-") && /^[0-9a-f-]{32,36}$/.test(c.value))
    .map((c) => c.value)
    .slice(0, 50);
  if (!secrets.length) return done;
  try {
    const { data } = await (await serverClient()).auth.getClaims();
    if (!data?.claims.sub) return done;
    // 수집이 꺼졌는지·동의했는지·방금 가입했는지는 DB가 확인. 함수가 아직 없어도 조용히 넘어감
    await createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } }).rpc("stats_guest_signup", { p_user: data.claims.sub, p_secrets: secrets });
  } catch {}
  return done;
}
