/** 도움말 글. 버튼 이름은 실제 화면과 같아야 하니, 화면의 버튼 이름을 바꾸면 여기도 고침 */
export type HelpId = "tabs" | "days" | "offline" | "event" | "answer" | "confirm" | "invite" | "record" | "push";
export const HELP_GROUPS = ["홈", "모임방", "초대", "기록", "알림"] as const;
export type HelpGroup = (typeof HELP_GROUPS)[number];
export type HelpItem = { id: HelpId; group: HelpGroup; q: string; steps: string[]; go: { href: string; label: string } };

const AVAIL = { href: "/?avail=1", label: "모임 가능일 열기" };
const ROOMS = { href: "/rooms", label: "모임방 열기" };
const ME = { href: "/me", label: "내 정보 열기" };

export const HELP: readonly HelpItem[] = [
  {
    id: "tabs",
    group: "홈",
    q: "[내 일정]과 [모임 가능일]은 뭐가 달라요?",
    steps: ["[내 일정]은 내 약속을 적는 달력이에요.", "[모임 가능일]은 모임에 쓸 수 있는 날과 시간을 정하는 곳이에요.", "내 일정과 겹치는 시간은 모임 가능일에서 자동으로 빠져요. 빼고 싶지 않으면 모임 가능일 아래쪽 [개인 일정 자동 반영]을 꺼요."],
    go: AVAIL,
  },
  {
    id: "event",
    group: "홈",
    q: "일정을 추가하고 고치려면요?",
    steps: ["[내 일정]에서 날짜를 고르고 [일정 추가]를 눌러요.", "고치거나 지우려면 목록이나 시간표에서 그 일정을 눌러요.", "반복 일정은 [이 날만] 바꿀지 [이후 전부] 바꿀지 고를 수 있어요."],
    go: { href: "/?avail=0", label: "홈 열기" },
  },
  {
    id: "days",
    group: "홈",
    q: "여러 날을 한 번에 바꾸려면요?",
    steps: ["[모임 가능일]에서 [여러 날 선택]을 눌러요.", "바꿀 날을 모두 누르고 [가능] · [시간 지정] · [불가능] 중에서 골라요.", "아래 [선택한 N일에 적용]을 눌러야 저장돼요."],
    go: AVAIL,
  },
  {
    id: "offline",
    group: "홈",
    q: "온라인과 오프라인 시간은 왜 따로예요?",
    steps: ["오프라인 모임은 이동 시간이 있어서 되는 시간이 다를 수 있어요.", "온라인 시간을 오프라인으로 저절로 옮기지 않아요.", "온라인 평소 시간을 정해 뒀다면, [오프라인]을 고르고 [온라인 설정 가져오기]를 눌러 저장하면 한 번에 채울 수 있어요."],
    go: AVAIL,
  },
  {
    id: "answer",
    group: "모임방",
    q: "홈을 바꾸면 이미 낸 응답도 바뀌어요?",
    steps: ["[모임 가능일]을 바꾸면 홈 가능일과 연결된 응답은 함께 바뀌어요. 연결하지 않은 응답과 모임방에서 직접 고친 날은 그대로예요.", "[내 일정]에 새 일정을 넣으면 겹치는 시간은 이미 낸 응답에서도 빠질 수 있어요. [개인 일정 자동 반영]이 켜져 있을 때예요.", "직접 고친 날을 홈과 다시 맞추려면 [내 응답 수정]에서 [홈 기준으로 되돌리기]를 누르고 저장해요."],
    go: ROOMS,
  },
  {
    id: "confirm",
    group: "모임방",
    q: "추천에 없는 날로 확정할 수 있어요?",
    steps: ["방장은 추천 일정 아래 [날짜를 직접 정해서 확정하기]를 쓸 수 있어요.", "두 명 이상 모이면 이 버튼이 보여요.", "아직 응답하지 않은 사람이 있어도 확정할 수 있어요."],
    go: ROOMS,
  },
  {
    id: "invite",
    group: "초대",
    q: "가입하지 않은 친구도 부를 수 있어요?",
    steps: ["방장이 친구를 부르는 창에서 [링크로 게스트 참여 허용]을 켜고 초대 링크를 보내요.", "게스트는 가입하지 않고 그 모임방에서만 응답할 수 있어요.", "링크를 가진 게스트는 멤버 이름과 가능 시간을 볼 수 있어요."],
    go: ROOMS,
  },
  {
    id: "record",
    group: "기록",
    q: "지난 모임을 기록으로 모으려면요?",
    steps: ["[기록] 탭에서 [카테고리 연결하기]를 누르고 모을 카테고리를 골라요.", "그 카테고리의 끝난 일정이 작품별로 모여요.", "확정된 모임은 모임방에서 [내 카테고리]를 그 카테고리로 골라 두어야 모여요.", "나중에는 홈 ⋯ 메뉴의 [카테고리 관리]에서 카테고리마다 모을지 바꿀 수 있어요."],
    go: { href: "/records", label: "기록 열기" },
  },
  {
    id: "push",
    group: "알림",
    q: "휴대폰 알림이 안 와요",
    steps: ["아이폰은 내 정보의 [앱 다운로드]로 설치해야 알림을 받을 수 있어요.", "휴대폰 설정에서 알림이 꺼져 있지 않은지 확인해요.", "내 정보에서 [테스트 알림 보내기]를 눌러 확인해요."],
    go: ME,
  },
];

export const helpOf = (id: string): HelpItem | null => HELP.find((h) => h.id === id) ?? null;

const plain = (s: string) => s.toLowerCase().replace(/\s/g, "");
/** 띄어쓰기·대소문자를 무시하고 질문과 설명에서 찾음 */
export function searchHelp(q: string, group: HelpGroup | null): HelpItem[] {
  const k = plain(q);
  return HELP.filter((h) => (!group || h.group === group) && plain(h.q + h.steps.join("")).includes(k));
}
