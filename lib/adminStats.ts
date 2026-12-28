import type { DateStr } from "./time";

/** null = 아직 자료 없음 (0과 다름) */
export type Rate = { num: number; den: number } | null;
export type AdminStats = {
  members: { total: number; joined: number };
  active: { today: number | null; wau: number | null; mau: number | null; days: { day: DateStr; n: number | null }[] };
  devices: { mobile: number; pc: number; both: number } | null;
  /** 최근 90일에 관찰이 끝난 집단의 합 */
  rates: Record<"d7" | "d30" | "confirm14" | "second30" | "invite_host30" | "guest_signup30", Rate>;
  confirmDays: { median: number; n: number } | null;
  rooms: { created: number; confirmed: number | null; deleted: number | null; online: number; offline: number; unset: number };
  guests: number | null;
  records: { on: number; has: number; reviewed: number };
  /** 하루치가 처음 있는 날 · 마지막으로 정리한 날 */
  since: DateStr | null;
  until: DateStr | null;
  /** owner에게만 */
  todo: { fresh: number; waiting: number; testing: number } | null;
};

export const NONE = "자료 없음";
/** 이보다 적으면 퍼센트 대신 수만 보임 */
const FEW = 20;
type Text = { main: string; sub: string };

export function rateText(r: Rate, unit: "명" | "개" = "명"): Text {
  if (!r || r.den === 0) return { main: NONE, sub: "" };
  const parts = `${r.num}/${r.den}${unit}`;
  return r.den < FEW ? { main: parts, sub: "표본 적음" } : { main: `${Math.round((r.num / r.den) * 100)}%`, sub: parts };
}

/** 나눔 막대 옆 글자: "63명 · 65%". 전체가 적으면 수만 */
export const partText = (n: number, total: number, unit: "명" | "개" = "명") => `${n}${unit}${total < FEW ? "" : ` · ${Math.round((n / total) * 100)}%`}`;
export const countText = (n: number | null, unit: "명" | "개" = "명") => (n === null ? NONE : `${n}${unit}`);
/** 기간 안에 모으지 않은 날이 있음: 모은 날의 것만 센 값 */
export const hasGap = (s: AdminStats) => s.active.days.some((d) => d.n === null);

export type MetricSource = "기존 DB" | "일부만 기존" | "새로 수집" | "미측정";
export const SOURCES: readonly { name: MetricSource; note: string }[] = [
  { name: "기존 DB", note: "지금도 셀 수 있음" },
  { name: "일부만 기존", note: "과거 값은 불완전" },
  { name: "새로 수집", note: "시작한 뒤부터" },
  { name: "미측정", note: "재지 않음" },
];

const COHORT = "최근 90일에 관찰 기간이 끝난 대상을 합친 값이에요.";
type MetricDef = { id: string; group: string; name: string; source: MetricSource; num?: string; den?: string; note: string; value: (s: AdminStats) => Text };
const plain = (n: number | null, sub: string, unit: "명" | "개" = "명"): Text => ({ main: countText(n, unit), sub: n === null ? "" : sub });
const days = (s: AdminStats) => `최근 ${s.active.days.length}일`;

/** 이용 분석의 지표. 계산은 DB(0046 `_stats_roll`, 0047 `admin_stats`)가 하고, 여기 글은 그 기준과 같아야 함 */
export const METRICS: readonly MetricDef[] = [
  { id: "members", group: "사용자", name: "회원 수", source: "기존 DB", num: "지금 가입돼 있는 회원", note: "탈퇴한 회원은 바로 지워져서 과거의 회원 수는 다시 만들 수 없어요. 운영자와 테스트 사용자는 빼요.", value: (s) => plain(s.members.total, `${days(s)} +${s.members.joined}명`) },
  { id: "dau", group: "사용자", name: "하루 활성 (DAU)", source: "새로 수집", num: "그날 앱을 한 번 이상 연 회원", note: "한국 시간 0시 기준이에요. 같은 사람이 여러 번 열어도 1명이에요. 오늘 값은 아직 끝나지 않은 하루예요.", value: (s) => plain(s.active.today, "오늘 지금까지") },
  { id: "wau", group: "사용자", name: "주간 활성 (WAU)", source: "새로 수집", num: "어제까지 7일 동안 하루 이상 연 회원", note: "7일이 다 모인 뒤부터 보여요.", value: (s) => plain(s.active.wau, "어제까지 7일") },
  { id: "mau", group: "사용자", name: "월간 활성 (MAU)", source: "새로 수집", num: "어제까지 30일 동안 하루 이상 연 회원", note: "30일이 다 모인 뒤부터 보여요.", value: (s) => plain(s.active.mau, "어제까지 30일") },
  { id: "d7", group: "사용자", name: "7일 재사용률", source: "새로 수집", num: "가입 1~7일 뒤 하루 이상 다시 연 회원", den: "가입한 지 7일이 지난 회원", note: `가입한 날은 다시 온 것으로 치지 않아요. 그 사이 탈퇴한 회원은 빠져요. ${COHORT}`, value: (s) => rateText(s.rates.d7) },
  { id: "d30", group: "사용자", name: "30일 재사용률", source: "새로 수집", num: "가입 24~30일 뒤 하루 이상 연 회원", den: "가입한 지 30일이 지난 회원", note: `대상이 20명보다 적으면 퍼센트 대신 사람 수만 보여요. ${COHORT}`, value: (s) => rateText(s.rates.d30) },
  { id: "devices", group: "사용자", name: "모바일 · PC", source: "새로 수집", num: "어제까지 30일 동안 연 회원을 모바일만 · PC만 · 둘 다로 나눔", note: "화면 너비가 768px 이상이면 PC로 세요. 태블릿도 PC예요.", value: (s) => (s.devices ? { main: `${s.devices.mobile} · ${s.devices.pc}명`, sub: `둘 다 ${s.devices.both}명` } : { main: NONE, sub: "" }) },
  { id: "confirm14", group: "모임방", name: "14일 안 확정률", source: "일부만 기존", num: "만든 뒤 14일 안에 처음 확정된 방", den: "만든 지 14일이 지난 방. 중간에 지워진 방도 포함", note: `모으기 전에 만든 방은 처음 확정한 때가 남지 않아 넣지 않아요. ${COHORT}`, value: (s) => rateText(s.rates.confirm14, "개") },
  { id: "confirm_days", group: "모임방", name: "확정까지 걸린 시간", source: "일부만 기존", num: "만든 때부터 처음 확정까지의 중앙값", den: "14일 안에 확정된 방", note: `다시 조율한 방도 처음 확정한 때로 계산해요. ${COHORT}`, value: (s) => (s.confirmDays ? { main: `${s.confirmDays.median}일`, sub: `${s.confirmDays.n}개 중앙값` } : { main: NONE, sub: "" }) },
  { id: "second30", group: "모임방", name: "두 번째 방 개설률", source: "일부만 기존", num: "첫 방을 만든 뒤 30일 안에 하나 더 만든 회원", den: "첫 방을 만든 지 30일이 지난 회원", note: `방장을 넘겨받은 것은 세지 않아요. 모으기 전에 방을 만든 적 있는 회원은 빼요. ${COHORT}`, value: (s) => rateText(s.rates.second30) },
  { id: "invite_host30", group: "모임방", name: "초대받은 회원의 개설률", source: "새로 수집", num: "처음 초대로 들어온 뒤 30일 안에 첫 방을 만든 회원", den: "초대로 처음 참여한 지 30일이 지난 회원", note: `이미 방을 만들거나 참여한 적 있는 회원은 빼요. ${COHORT}`, value: (s) => rateText(s.rates.invite_host30) },
  { id: "mode", group: "모임방", name: "온라인 · 오프라인", source: "기존 DB", num: "기간 안에 만든 방의 진행 방식", note: "모으기 전에 지워진 방은 셀 수 없어요. 방식을 정하지 않은 방은 추정하지 않고 미정으로 보여요.", value: (s) => (s.rooms.created ? { main: `${s.rooms.online} · ${s.rooms.offline}개`, sub: `${days(s)} · 미정 ${s.rooms.unset}개` } : { main: "0개", sub: days(s) }) },
  { id: "guests", group: "게스트 · 기록", name: "게스트 참여", source: "일부만 기존", num: "초대 링크로 가입 없이 참여한 횟수", note: "한 사람이 두 방에 참여하면 2명으로 세요. 모으기 전에 참여한 게스트는 넣지 않아요.", value: (s) => plain(s.guests, `${days(s)}${hasGap(s) ? " · 모은 날만" : ""}`) },
  { id: "guest_signup30", group: "게스트 · 기록", name: "게스트의 회원가입", source: "새로 수집", num: "참여한 뒤 30일 안에 같은 브라우저에서 가입", den: "참여한 지 30일이 지난 게스트", note: `기기를 바꾸거나 방에서 나간 뒤 가입하면 알 수 없어서 실제보다 적게 나와요. 누가 가입했는지는 남기지 않아요. ${COHORT}`, value: (s) => rateText(s.rates.guest_signup30) },
  { id: "records", group: "게스트 · 기록", name: "기록 기능", source: "기존 DB", num: "지금 기록이 하나 이상 있는 회원", note: "작품 이름과 후기 내용은 운영자 화면에서 볼 수 없어요.", value: (s) => plain(s.records.has, `후기·별점 ${s.records.reviewed}명`) },
  { id: "invite_open", group: "게스트 · 기록", name: "초대 화면에서 참여까지", source: "미측정", note: "초대 화면을 연 사람을 구별할 근거가 없어서 재지 않아요.", value: () => ({ main: "미측정", sub: "" }) },
];

/** 세로 눈금: 0부터 같은 간격 4개. 사람 수라 정수만 */
export function ticks(max: number): number[] {
  const raw = Math.max(1, max / 3);
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * p).find((v) => v >= raw)!;
  return [0, 1, 2, 3].map((i) => i * step);
}

/** 자료가 이어진 구간과 빈 구간으로 나눔 [시작, 끝] (끝 포함) */
export function runs(days: readonly { n: number | null }[]): { empty: boolean; from: number; to: number }[] {
  const out: { empty: boolean; from: number; to: number }[] = [];
  days.forEach((d, i) => {
    const last = out[out.length - 1];
    if (last && last.empty === (d.n === null)) last.to = i;
    else out.push({ empty: d.n === null, from: i, to: i });
  });
  return out;
}
