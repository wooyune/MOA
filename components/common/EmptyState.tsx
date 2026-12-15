import type { ReactNode } from "react";
import { SCALLOP_PATH } from "@/lib/icons";

/** C-01 빈 화면. 물결 원 + 제목 + 설명 + 버튼(선택) */
export default function EmptyState({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2.5 px-6 py-10 text-center">
      <svg width="72" height="72" viewBox="0 0 24 24" aria-hidden>
        <path d={SCALLOP_PATH} className="fill-lime" />
        <circle cx="12" cy="12" r="3.2" className="fill-navy" />
      </svg>
      <p className="text-subtitle font-bold">{title}</p>
      {description && <p className="text-[13px] leading-normal text-sub">{description}</p>}
      {action && <div className="mt-1.5">{action}</div>}
    </div>
  );
}
