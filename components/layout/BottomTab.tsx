"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, isActive } from "@/lib/nav";

// C-01 하단 탭: 모바일에서만 보임(md 이상에서는 숨김).
// TODO: 바텀시트를 전체로 펼치면 숨기기, 친구 탭에 받은 요청 개수 표시
export default function BottomTab() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 flex h-16 border-t border-gray-100 bg-background md:hidden">
      {NAV_ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={`flex flex-1 items-center justify-center text-sm ${
            isActive(pathname, item.href) ? "font-semibold text-accent" : "text-muted"
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
