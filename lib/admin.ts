import { STATUS_LABEL, type FeedbackStatus } from "./feedback";
import type { FeatureKey } from "./features";
import type { IconName } from "./icons";

/** 서비스 운영자 상태(DB `admin_state`). 모임방의 방장과 상관없음. mfa = 명단에는 있지만 2단계 인증 전 */
export type AdminState = "none" | "mfa" | "viewer" | "owner";
export type AdminTab = { href: "/admin" | "/admin/analysis" | "/admin/feedback" | "/admin/news" | "/admin/flags" | "/admin/log"; label: string; icon: IconName; ownerOnly: boolean };

export const ADMIN_TABS: readonly AdminTab[] = [
  { href: "/admin", label: "현황", icon: "stats", ownerOnly: false },
  { href: "/admin/analysis", label: "이용 분석", icon: "search", ownerOnly: false },
  { href: "/admin/feedback", label: "의견", icon: "pen", ownerOnly: true },
  { href: "/admin/news", label: "새 소식", icon: "bell", ownerOnly: true },
  { href: "/admin/flags", label: "기능 공개", icon: "lock", ownerOnly: true },
  { href: "/admin/log", label: "작업 기록", icon: "list", ownerOnly: true },
];

/** 이 권한으로 볼 수 있는 메뉴. 진짜 확인은 DB 함수가 함 */
export const adminTabs = (state: AdminState) => (state === "owner" ? ADMIN_TABS : state === "viewer" ? ADMIN_TABS.filter((t) => !t.ownerOnly) : []);

export const FEATURES: Record<FeatureKey, { name: string; note: string }> = {
  feedback: { name: "의견 보내기", note: "회원이 불편한 점과 바라는 점을 보내요" },
  news: { name: "새 소식", note: "바뀐 점을 앱 안에서 알려요" },
  stats: { name: "이용 통계 수집", note: "이용 추세를 합계로 모아요. 새 처리방침에 동의한 회원만 모으니, 시행한 뒤에 켜요" },
};
/** DB에는 있는데 이 화면이 모르는 이름이면 그대로 보임 */
export const featureName = (key: string) => FEATURES[key as FeatureKey]?.name ?? key;

export type Level = 0 | 1 | 2;
export const LEVELS = ["비활성", "테스트", "전체"] as const;

const TIME = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });
export const when = (iso: string) => TIME.format(new Date(iso));

export type LogRow = { id: number; at: string; admin: string | null; action: string; target: string | null };
export function logText({ action, target }: LogRow): string {
  if (action === "flag") {
    const [key, level] = (target ?? "").split(":");
    return `기능 공개: ${featureName(key)} → ${LEVELS[Number(level)] ?? level}`;
  }
  if (action === "tester_on") return "테스트 사용자 추가";
  if (action === "tester_off") return "테스트 사용자 빼기";
  const [id, to] = (target ?? "").split(":");
  if (action === "feedback_status") return `의견 #${id} 상태: ${STATUS_LABEL[to as FeedbackStatus] ?? to}`;
  if (action === "feedback_dup") return to ? `의견 #${id} → #${to}에 묶기` : `의견 #${id} 묶음 풀기`;
  if (action === "feedback_reply") return `의견 #${id}에 답변`;
  if (action === "news_save") return `소식 #${id} 저장`;
  if (action === "news_on") return `소식 #${id} 게시`;
  if (action === "news_off") return `소식 #${id} 게시 내리기`;
  return [action, target].filter(Boolean).join(" ");
}
