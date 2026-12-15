import type { IconName } from "./icons";

// 하단 탭(모바일)과 헤더 메뉴(PC)가 같이 쓰는 메뉴 목록 (기능 정의서 C-01)
export const NAV_ITEMS: readonly { href: "/" | "/rooms" | "/friends"; label: string; icon: IconName }[] = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/rooms", label: "모임방", icon: "room" },
  { href: "/friends", label: "친구", icon: "friends" },
];

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}
