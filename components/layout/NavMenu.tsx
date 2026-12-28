"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "@/components/common/Icon";
import { NAV_ITEMS, isActive } from "@/lib/nav";
import { useSession } from "@/lib/session";

// PC 헤더 메뉴 (768px 이상). 프로필 옆. 켜진 메뉴는 남색 알약 + 라임 아이콘
export default function NavMenu({ className = "" }: { className?: string }) {
  const pathname = usePathname();
  const { friendRequests } = useSession();
  return (
    <nav aria-label="주 메뉴" className={`gap-1 ${className}`}>
      {NAV_ITEMS.map((item) => {
        const on = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            data-guide={item.href === "/rooms" ? "rooms" : undefined}
            aria-current={on ? "page" : undefined}
            className={`relative flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm ${on ? "bg-navy font-bold text-white" : "font-semibold text-sub hover:bg-fill"}`}
          >
            <Icon name={item.icon} size={18} className={on ? "text-lime" : ""} />
            {item.label}
            {item.href === "/friends" && friendRequests > 0 && (
              <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-[5px] text-[11px] font-extrabold text-white">{friendRequests}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
