/** 홈 캘린더 일정 색. null(기본) = 회색. 클래스는 Tailwind가 찾을 수 있게 그대로 적어 둠 */
export type EventColor = "red" | "orange" | "yellow" | "green" | "blue" | "purple" | "pink";

type Spec = { key: EventColor | null; label: string; dot: string; block: string; chip: string; line: string };

export const EVENT_COLORS: Spec[] = [
  { key: null, label: "회색", dot: "bg-gray-strong", block: "bg-fill", chip: "bg-fill", line: "shadow-[inset_3px_0_0_var(--color-gray-strong)]" },
  { key: "red", label: "빨강", dot: "bg-ev-red", block: "bg-ev-red-light", chip: "bg-ev-red-light", line: "shadow-[inset_3px_0_0_var(--color-ev-red)]" },
  { key: "orange", label: "주황", dot: "bg-ev-orange", block: "bg-ev-orange-light", chip: "bg-ev-orange-light", line: "shadow-[inset_3px_0_0_var(--color-ev-orange)]" },
  { key: "yellow", label: "노랑", dot: "bg-ev-yellow", block: "bg-ev-yellow-light", chip: "bg-ev-yellow-light", line: "shadow-[inset_3px_0_0_var(--color-ev-yellow)]" },
  { key: "green", label: "초록", dot: "bg-ev-green", block: "bg-ev-green-light", chip: "bg-ev-green-light", line: "shadow-[inset_3px_0_0_var(--color-ev-green)]" },
  { key: "blue", label: "파랑", dot: "bg-ev-blue", block: "bg-ev-blue-light", chip: "bg-ev-blue-light", line: "shadow-[inset_3px_0_0_var(--color-ev-blue)]" },
  { key: "purple", label: "보라", dot: "bg-ev-purple", block: "bg-ev-purple-light", chip: "bg-ev-purple-light", line: "shadow-[inset_3px_0_0_var(--color-ev-purple)]" },
  { key: "pink", label: "분홍", dot: "bg-ev-pink", block: "bg-ev-pink-light", chip: "bg-ev-pink-light", line: "shadow-[inset_3px_0_0_var(--color-ev-pink)]" },
];

export const eventColor = (c: string | null | undefined) => EVENT_COLORS.find((x) => x.key === (c ?? null)) ?? EVENT_COLORS[0];
