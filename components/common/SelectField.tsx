import { useId, type SelectHTMLAttributes } from "react";
import Icon from "./Icon";

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  options: readonly string[];
  error?: string;
  hint?: string;
};

/** C-01 고르기 칸. TextField와 같은 높이·테두리, 오른쪽에 아래 화살표 */
export default function SelectField({ label, options, error, hint, className = "", ...rest }: Props) {
  const id = useId();
  const msgId = `${id}-msg`;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-[13px] font-semibold">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? msgId : undefined}
          className={`h-[52px] w-full appearance-none rounded-lg bg-surface pl-4 pr-11 text-base text-ink outline-none ${
            error
              ? "shadow-[inset_0_0_0_2px_var(--color-danger)]"
              : "shadow-[inset_0_0_0_1.5px_var(--color-border)] focus:shadow-[inset_0_0_0_2px_var(--color-navy)]"
          }`}
          {...rest}
        >
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <Icon name="down" size={20} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sub" />
      </div>
      {(error || hint) && (
        <span id={msgId} className={`text-caption ${error ? "font-semibold text-danger-text" : "text-sub"}`}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
}
