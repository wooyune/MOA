import type { ReactNode } from "react";

type Tone = "dday" | "todo" | "talking" | "confirmed" | "keep" | "count";

const TONE: Record<Tone, string> = {
  dday: "bg-lime text-ink",
  todo: "bg-lime text-ink", // 새 모임(아직 안 열어 봄)
  talking: "bg-sky-light text-ink", // 협의 중
  confirmed: "bg-navy text-white", // 확정
  keep: "bg-keep-light text-ink", // 2주 유지: 주황은 점으로만
  count: "bg-danger text-white min-w-[18px] justify-center", // 숫자
};

/** C-01 배지 */
export default function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-[5px] rounded-full px-[9px] py-[5px] text-caption font-extrabold leading-none ${TONE[tone]}`}>
      {tone === "keep" && <span aria-hidden className="size-[7px] rounded-full bg-keep" />}
      {children}
    </span>
  );
}
