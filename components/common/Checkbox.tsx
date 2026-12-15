import type { InputHTMLAttributes, ReactNode } from "react";
import Icon from "./Icon";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { children: ReactNode; large?: boolean };

/** C-01 체크박스 (약관 동의 등). 켜짐: 네이비 + 라임 체크 / 꺼짐: 진한 회색 테두리 */
export default function Checkbox({ children, large, className = "", ...rest }: Props) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-center gap-3 ${className}`}>
      <input type="checkbox" className="peer sr-only" {...rest} />
      <span
        aria-hidden
        className={`flex shrink-0 items-center justify-center rounded-sm bg-surface text-transparent shadow-[inset_0_0_0_1.5px_var(--color-gray-strong)] peer-checked:bg-navy peer-checked:text-lime peer-checked:shadow-none peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-navy ${
          large ? "size-[26px]" : "size-6"
        }`}
      >
        <Icon name="check" size={large ? 16 : 14} />
      </span>
      <span className={large ? "text-base font-bold" : "text-sm"}>{children}</span>
    </label>
  );
}
