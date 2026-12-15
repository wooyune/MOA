import { useId, type InputHTMLAttributes } from "react";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  /** 오류 문구가 있으면 빨간 테두리 + 빨간 글자 */
  error?: string;
  hint?: string;
  /** 글자 수 표시 (maxLength와 같이 씀) */
  showCount?: boolean;
};

/** C-01 입력칸. 높이 52, 기본 테두리 → 입력 중 네이비 2px → 오류 빨강 2px */
export default function TextField({ label, error, hint, showCount, className = "", value, maxLength, ...rest }: Props) {
  const id = useId();
  const msgId = `${id}-msg`;
  const len = typeof value === "string" ? value.length : 0;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-[13px] font-semibold">
        {label}
      </label>
      <input
        id={id}
        value={value}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? msgId : undefined}
        className={`h-[52px] rounded-lg bg-surface px-4 text-base text-ink outline-none placeholder:text-faint ${
          error
            ? "shadow-[inset_0_0_0_2px_var(--color-danger)]"
            : "shadow-[inset_0_0_0_1.5px_var(--color-border)] focus:shadow-[inset_0_0_0_2px_var(--color-navy)]"
        }`}
        {...rest}
      />
      {(error || hint || showCount) && (
        <div className="flex justify-between text-caption">
          <span id={msgId} className={error ? "font-semibold text-danger-text" : "text-sub"}>
            {error ?? hint}
          </span>
          {showCount && maxLength && (
            <span className="text-sub">
              {len}/{maxLength}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
