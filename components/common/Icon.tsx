import { ICONS, type IconName } from "@/lib/icons";

type Props = {
  name: IconName;
  size?: number;
  className?: string;
  /** 뜻이 있는 아이콘이면 이름을 주고, 꾸밈이면 비워 둡니다 */
  label?: string;
};

/** C-01 아이콘. 색은 글자색(currentColor)을 따릅니다. */
export default function Icon({ name, size = 24, className, label }: Props) {
  const icon: { d: string; transform?: string; evenOdd?: boolean } = ICONS[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={icon.d} transform={icon.transform} fill="currentColor" fillRule={icon.evenOdd ? "evenodd" : undefined} />
    </svg>
  );
}
