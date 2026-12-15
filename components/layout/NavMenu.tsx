"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, isActive } from "@/lib/nav";

// PC 헤더 메뉴 (768px 이상). 기획서 기준: 헤더 왼쪽 프로필 옆. PC 디자인은 아직 정하지 않음.
export default function NavMenu({ className = "" }: { className?: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="주 메뉴" className={`gap-1 ${className}`}>
      {NAV_ITEMS.map((item) => {
        const on = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={on ? "page" : undefined}
            className={`rounded-md px-3 py-2 text-body ${on ? "bg-sky-light font-bold text-navy" : "font-medium text-sub"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
