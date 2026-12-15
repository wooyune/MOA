import Link from "next/link";
import { Suspense } from "react";
import NavMenu from "./NavMenu";

// C-01 헤더: 왼쪽 프로필(내 정보), PC에서는 가운데에 메뉴, 오른쪽 알림
export default function Header() {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-gray-100 bg-background px-4">
      <Link href="/me" aria-label="내 정보" className="size-8 rounded-full bg-gray-200" />
      {/* PC(768px 이상)에서만 보이는 메뉴. 모바일은 하단 탭을 씁니다. */}
      <Suspense fallback={null}>
        <NavMenu className="hidden md:flex" />
      </Suspense>
      <Link href="/notifications" aria-label="알림" className="relative size-8 rounded-full bg-gray-100">
        {/* TODO: 안 읽은 알림이 있으면 빨간 점 */}
      </Link>
    </header>
  );
}
