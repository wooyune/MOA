import { NextResponse, type NextRequest } from "next/server";
import { serverClient } from "@/lib/supabase/server";

// 카카오 로그인에서 돌아오는 곳. 코드를 세션으로 바꾸고 next로 보냅니다.
// 가입이 덜 된 사람은 화면 쪽(SessionGate)이 약관·닉네임 단계로 보냅니다.
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  if (code) {
    const supabase = await serverClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(new URL("/login?error=login" + (next !== "/" ? `&next=${encodeURIComponent(next)}` : ""), url.origin));
}

function safeNext(v: string | null) {
  return v && v.startsWith("/") && !v.startsWith("//") ? v : "/";
}
