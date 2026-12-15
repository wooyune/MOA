"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, isActive } from "@/lib/nav";

// PC 헤더 메뉴
export default function NavMenu({ className = "" }: { className?: string }) {
  const pathname = usePathname();
  return (
    <nav className={`gap-6 ${className}`}>
      {NAV_ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={isActive(pathname, item.href) ? "font-semibold text-accent" : "text-muted"}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
