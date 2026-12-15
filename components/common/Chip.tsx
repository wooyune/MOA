import type { ButtonHTMLAttributes } from "react";
import Icon from "./Icon";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; dropdown?: boolean };

/**
 * C-01 칩. 필터는 selected로 켜고 끔(왼쪽에 모음), 정렬은 dropdown으로 테두리 박스(오른쪽 끝).
 */
export default function Chip({ selected, dropdown, className = "", children, type = "button", ...rest }: Props) {
  const look = dropdown
    ? "bg-surface text-ink font-bold shadow-[inset_0_0_0_1.5px_var(--color-border)] pl-3.5 pr-2.5"
    : selected
      ? "bg-navy text-white font-bold px-3.5"
      : "bg-fill text-ink font-semibold px-3.5";
  return (
    <button type={type} aria-pressed={dropdown ? undefined : selected} className={`inline-flex h-9 items-center gap-1 rounded-full text-[13px] ${look} ${className}`} {...rest}>
      {children}
      {dropdown && <Icon name="down" size={16} />}
    </button>
  );
}
