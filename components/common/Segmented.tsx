"use client";

/** 알약 모양 전환 (온라인 | 오프라인, 하루 | 기간). 누르는 높이 44px */
export default function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
}: {
  label: string;
  value: T;
  options: { v: T; label: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  className?: string;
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
          className={`relative flex min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full px-3 text-[13px] font-bold after:absolute after:-inset-y-1 after:inset-x-0 disabled:text-faint ${
            value === o.v ? "bg-surface text-ink shadow-[0_1px_2px_rgba(31,42,68,0.15)]" : "text-sub"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
