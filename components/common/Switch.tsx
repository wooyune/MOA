"use client";

import type { ReactNode } from "react";

type Props = { checked: boolean; onChange: (next: boolean) => void; label: string; description?: ReactNode };

/** C-01 스위치 (알림 설정 등). 켜짐: 네이비 + 라임 손잡이 */
export default function Switch({ checked, onChange, label, description }: Props) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-4 border-b border-line">
      <div className="flex flex-col gap-0.5">
        <span className="text-body font-semibold">{label}</span>
        {description && <span className="text-caption text-sub">{description}</span>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`flex h-8 w-[52px] shrink-0 rounded-full p-[3px] transition-colors ${checked ? "justify-end bg-navy" : "justify-start bg-border"}`}
      >
        <span className={`size-[26px] rounded-full shadow-[0_1px_3px_rgba(31,42,68,0.25)] ${checked ? "bg-lime" : "bg-surface"}`} />
      </button>
    </div>
  );
}
