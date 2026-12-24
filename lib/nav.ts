import type { IconName } from "./icons";

export type NavItem = { href: "/" | "/rooms" | "/records" | "/friends"; label: string; icon: IconName };

// 하단 탭(모바일)과 헤더 메뉴(PC)가 같이 쓰는 메뉴 목록 (기능 정의서 C-01)
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/rooms", label: "모임방", icon: "room" },
  { href: "/friends", label: "친구", icon: "friends" },
];

const RECORDS: NavItem = { href: "/records", label: "기록", icon: "record" };

/** 기록을 켠 사람은 모임방과 친구 사이에 "기록" (홈 · 모임방 · 기록 · 친구) */
export function navItems(recordsEnabled: boolean): readonly NavItem[] {
  return recordsEnabled ? [NAV_ITEMS[0], NAV_ITEMS[1], RECORDS, NAV_ITEMS[2]] : NAV_ITEMS;
}

export function isActive(pathname: string, href: string) {
  if (isDetail(pathname) && (pathname.startsWith("/me") || pathname.startsWith("/notifications"))) return false;
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/** 상세 화면: 모바일에서 헤더·하단 탭을 숨기고 자기 위쪽 바를 씀 */
export function isDetail(pathname: string) {
  return (
    /^\/rooms\/.+/.test(pathname) ||
    /^\/friends\/.+/.test(pathname) ||
    /^\/records\/.+/.test(pathname) ||
    pathname.startsWith("/me") ||
    pathname.startsWith("/notifications") ||
    pathname.startsWith("/help") ||
    pathname.startsWith("/feedback") ||
    pathname.startsWith("/news")
  );
}
