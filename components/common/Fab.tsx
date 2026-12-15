import Link from "next/link";
import Icon from "./Icon";

/** C-01 떠 있는 버튼. 모임방 목록의 [모임 만들기]. 모바일은 탭 바 위 오른쪽 */
export default function Fab({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="fixed bottom-[78px] right-4 z-20 flex h-12 items-center gap-1.5 rounded-full bg-navy pl-3.5 pr-[18px] text-body font-bold text-white shadow-[0_8px_20px_rgba(31,42,68,0.28)] md:bottom-8 md:right-8"
    >
      <Icon name="plus" size={20} className="text-lime" />
      {label}
    </Link>
  );
}
