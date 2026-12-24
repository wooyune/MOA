import { useId, type ReactNode, type TextareaHTMLAttributes } from "react";

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: ReactNode; /** 글자 수 (maxLength와 같이 씀) */ showCount?: boolean };

/** 여러 줄 입력칸. TextField와 같은 테두리·글자 */
export default function TextArea({ label, hint, showCount, value, maxLength, className = "", ...rest }: Props) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-[13px] font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        maxLength={maxLength}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="min-h-[132px] resize-none rounded-lg bg-surface px-4 py-3 text-base leading-normal text-ink outline-none shadow-[inset_0_0_0_1.5px_var(--color-border)] [field-sizing:content] placeholder:text-faint focus:shadow-[inset_0_0_0_2px_var(--color-navy)]"
        {...rest}
      />
      {(hint || showCount) && (
        <div className="flex justify-between gap-2 text-caption text-sub">
          <span id={`${id}-hint`}>{hint}</span>
          {showCount && maxLength && (
            <span>
              {typeof value === "string" ? value.length : 0}/{maxLength}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
