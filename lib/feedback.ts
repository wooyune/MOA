/** 의견 보내기: 회원 화면과 운영자 화면이 같이 쓰는 이름과 쓰던 내용. 값은 DB(0044)와 같아야 함 */
export const KIND_LABEL = { bug: "오류 제보", idea: "기능 제안", pain: "사용 불편", other: "기타 문의" } as const;
export const SCREEN_LABEL = {
  home: "홈 · 내 일정",
  avail: "홈 · 모임 가능일",
  room: "모임방",
  records: "기록",
  friends: "친구",
  notifications: "알림 · 푸시",
  account: "로그인 · 내 정보",
  unknown: "잘 모르겠어요",
} as const;
export const STATUS_LABEL = { new: "접수", reviewing: "검토 중", planned: "반영 예정", done: "완료" } as const;
/** 상태 꼬리표 색 (`Tag`). 글자가 함께 있어 색만으로 나누지 않음 */
export const STATUS_TONE = { new: "lime", reviewing: "sky", planned: "sky", done: "navy" } as const;

export type FeedbackKind = keyof typeof KIND_LABEL;
export type FeedbackScreen = keyof typeof SCREEN_LABEL;
export type FeedbackStatus = keyof typeof STATUS_LABEL;
export const KINDS = Object.keys(KIND_LABEL) as FeedbackKind[];
export const SCREENS = Object.keys(SCREEN_LABEL) as FeedbackScreen[];
export const STATUSES = Object.keys(STATUS_LABEL) as FeedbackStatus[];

export const BODY_MIN = 5;
export const BODY_MAX = 1000;
export const bodyLength = (v: string) => [...v.trim()].length;

export type MyFeedback = { id: number; kind: FeedbackKind; screen: FeedbackScreen; body: string; status: FeedbackStatus; want_reply: boolean; reply: string | null; created_at: string };

const PATHS: [string, FeedbackScreen][] = [["/rooms", "room"], ["/records", "records"], ["/friends", "friends"], ["/notifications", "notifications"], ["/me", "account"]];
/** 보던 화면. 주소에는 방 id가 들어갈 수 있어 정해진 이름만 넘김 */
export const screenOf = (path: string): FeedbackScreen => (path === "/" ? "home" : (PATHS.find(([p]) => path === p || path.startsWith(p + "/"))?.[1] ?? "unknown"));
export const screenParam = (v: string | null): FeedbackScreen => SCREENS.find((s) => s === v) ?? "unknown";

/** 쓰던 내용. 이 탭에만, 쓴 사람의 id와 함께 둠. 보내거나 계정이 바뀌면 지움 */
export type Draft = { kind: FeedbackKind; screen: FeedbackScreen; body: string; reply: boolean };
const KEY = "moa:feedback";

export function dropDraft() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
}
export function saveDraft(uid: string, d: Draft) {
  if (!d.body.trim()) return dropDraft();
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ uid, ...d }));
  } catch {} // 저장 공간을 못 쓰는 브라우저: 화면에 있는 동안만 남음
}
export function loadDraft(uid: string): Draft | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    if (d?.uid !== uid || typeof d.body !== "string") return null;
    return { kind: KINDS.find((k) => k === d.kind) ?? "bug", screen: screenParam(d.screen), body: d.body, reply: d.reply !== false };
  } catch {
    return null;
  }
}
