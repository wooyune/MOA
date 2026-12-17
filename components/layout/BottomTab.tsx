"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "@/components/common/Icon";
import { navItems, isActive, isDetail } from "@/lib/nav";
import { useSession } from "@/lib/session";

// C-01 하단 탭: 모바일에서만 보임(md 이상에서는 숨김). 상세 화면에서는 숨김.
// 켜진 탭: 네이비 알약 + 라임 아이콘. 바텀시트를 전체로 펼치면 숨음(globals.css의 body[data-sheet=full]).
export default function BottomTab() {
  const pathname = usePathname();
  const { friendRequests, settings } = useSession();
  const items = navItems(!!settings?.records_enabled);
  if (isDetail(pathname)) return null;
  return (
    <>
      {/* 탭 높이만큼 아래 여백 */}
      <div aria-hidden className="h-[calc(64px+env(safe-area-inset-bottom))] shrink-0 md:hidden" />
      <nav
        data-bottom-tab
        aria-label="주 메뉴"
        className={`fixed inset-x-0 bottom-0 z-40 grid ${items.length === 4 ? "grid-cols-4" : "grid-cols-3"} border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] transition-transform duration-200 md:hidden`}
      >
        {items.map((item) => {
          const on = isActive(pathname, item.href);
          const badge = item.href === "/friends" && friendRequests > 0 ? friendRequests : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={on ? "page" : undefined}
              aria-label={badge ? `${item.label}, 받은 요청 ${badge}개` : undefined}
              className={`flex h-16 flex-col items-center justify-center gap-[3px] text-[11px] ${on ? "font-bold text-navy" : "font-medium text-sub"}`}
            >
              <span className={`relative flex h-[30px] w-[52px] items-center justify-center rounded-full ${on ? "bg-navy text-lime" : ""}`}>
                <Icon name={item.icon} size={22} />
                {badge > 0 && (
                  <span className="absolute -top-0.5 right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-[5px] text-[11px] font-extrabold text-white shadow-[0_0_0_2px_var(--color-surface)]">
                    {badge}
                  </span>
                )}
              </span>
              {item.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
