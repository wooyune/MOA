import { sendTest } from "@/lib/pushServer";

// 내 정보 [테스트 알림 보내기]: 로그인한 사람(Authorization: Bearer <access token>)의 기기에만 보내요
export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ ok: false, reason: "auth" }, { status: 401 });
  const r = await sendTest(token);
  return Response.json(r, { status: r.ok ? 200 : r.reason === "auth" ? 401 : 503 });
}
