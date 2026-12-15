import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "soft" | "outline" | "danger" | "ghost";
type Size = "lg" | "md" | "sm";

const VARIANT: Record<Variant, string> = {
  primary: "bg-navy text-white font-bold",
  secondary: "bg-lime text-ink font-bold", // 루틴대로 등록 같은 보조 동작
  soft: "bg-sky-light text-ink font-bold", // 후보 보기 같은 보조 동작
  outline: "bg-transparent text-ink font-semibold shadow-[inset_0_0_0_1.5px_var(--color-border)]",
  danger: "bg-danger text-white font-bold", // 삭제·나가기·내보내기·탈퇴
  ghost: "bg-fill text-ink font-semibold", // 팝업의 [취소]
};

const SIZE: Record<Size, string> = {
  lg: "h-[52px] rounded-xl px-5 text-base",
  md: "h-11 rounded-lg px-[18px] text-body",
  sm: "h-9 rounded-full px-3.5 text-[13px]",
};

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  block?: boolean;
  loading?: boolean;
};

/** C-01 버튼. 큰 52 / 보통 44 / 작은 36(알약). 비활성은 회색 칸 + 회색 글자 */
export default function Button({
  variant = "primary",
  size = "md",
  block = false,
  loading = false,
  disabled,
  className = "",
  children,
  type = "button",
  ...rest
}: Props) {
  const off = disabled || loading;
  return (
    <button
      type={type}
      disabled={off}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity active:opacity-80 ${SIZE[size]} ${
        disabled && !loading ? "bg-fill font-semibold text-gray-text" : VARIANT[variant]
      } ${loading ? "opacity-85" : ""} ${block ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {loading && (
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden className="animate-spin">
          <circle cx="12" cy="12" r="9" fill="none" stroke="var(--color-sky)" strokeWidth="3" />
          <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="var(--color-lime)" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}
      {children}
    </button>
  );
}
