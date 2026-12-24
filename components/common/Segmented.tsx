"use client";

import Icon from "./Icon";

/** 알약 모양 전환 (온라인 | 오프라인, 하루 | 기간). 누르는 높이 44px */
export default function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
  mark = false,
}: {
  label: string;
  value: T;
  options: { v: T; label: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  className?: string;
  /** 고른 칸에 체크 표시: 색과 상관없이 지금 값을 알아볼 수 있게 */
  mark?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex h-11 rounded-full bg-fill p-1 ${className}`}>
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          disabled={o.disabled}
          onClick={() => onChange(o.v)}
          className={`relative flex min-w-0 ${mark ? "flex-auto" : "flex-1"} items-center justify-center whitespace-nowrap rounded-full px-3 text-[13px] font-bold after:absolute after:-inset-y-1 after:inset-x-0 disabled:text-faint ${
            value === o.v ? "bg-surface text-ink shadow-[0_1px_2px_rgba(31,42,68,0.15)]" : "text-sub"
          }`}
        >
          {mark && value === o.v && <Icon name="check" size={14} className="mr-1 shrink-0 text-navy" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}
