/**
 * 오류를 안전하게 남기는 곳. 화면 · 작업 · 정해진 코드만 console에 남기고,
 * 원문 오류·주소·초대 코드·사람 id·제목·메모는 절대 넣지 않음. 외부로 보내지 않음.
 */
export type FailCode = "network" | "auth" | "denied" | "conflict" | "rejected" | "missing" | "server" | "unknown";
export type Screen = "admin" | "app" | "home" | "news" | "avail" | "event" | "feedback" | "todo" | "friends" | "room" | "guest" | "push";
export type Work = "load" | "save" | "delete" | "respond" | "confirm" | "settings" | "send";

/** 오류를 정해진 코드로만 바꿈. message는 분류에만 쓰고 돌려주지 않음 */
export function failCode(e: unknown): FailCode {
  const { code, status, name, message } = (e ?? {}) as { code?: unknown; status?: unknown; name?: unknown; message?: unknown };
  const c = typeof code === "string" ? code : "";
  const s = typeof status === "number" ? status : 0;
  if (name === "AuthRetryableFetchError" || (!c && /failed to fetch|fetch failed|networkerror|load failed/i.test(typeof message === "string" ? message : ""))) return "network";
  if (s === 401 || c === "PGRST301" || c === "PGRST302" || c === "PGRST303" || name === "AuthSessionMissingError") return "auth";
  if (s === 403 || c === "42501") return "denied";
  if (c === "P0409" || c === "23505" || c === "40001") return "conflict";
  if (c === "P0001" || /^2[23]/.test(c)) return "rejected"; // 서버가 조건을 확인하고 거절
  if (s === 404 || c === "PGRST116") return "missing";
  if (s >= 500 || /^(XX|53|57|58|08)/.test(c)) return "server";
  return "unknown";
}

const seen = new WeakSet<object>();
const last = new Map<string, number>();
/** 같은 화면·작업·코드는 이 시간 안에 한 번만 (자동 새로고침이 되풀이해도 쌓이지 않게) */
const QUIET_MS = 10_000;

/** 같은 실패는 한 번만 남김. 남겼으면 true */
export function reportFail(screen: Screen, work: Work, e: unknown, now = Date.now()): boolean {
  if (e && typeof e === "object") {
    if (seen.has(e)) return false;
    seen.add(e);
  }
  const code = failCode(e);
  const key = `${screen}/${work}/${code}`;
  if (now - (last.get(key) ?? -Infinity) < QUIET_MS) return false;
  last.set(key, now);
  console.error("[moa]", screen, work, code);
  return true;
}
