import Link from "next/link";
import { Suspense } from "react";
import Icon from "@/components/common/Icon";
import Logo from "@/components/common/Logo";
import NavMenu from "./NavMenu";

type Props = {
  /** 안 읽은 알림이 있으면 빨간 점 (TODO: Supabase 연결 후 실제 값) */
  hasUnread?: boolean;
};

// C-01 헤더: 왼쪽 내 프로필(→ 내 정보), 가운데 로고, 오른쪽 알림(→ 알림창)
// PC(768px 이상)는 프로필 옆에 메뉴가 붙음
export default function Header({ hasUnread = false }: Props) {
  return (
    <header className="sticky top-0 z-20 grid h-14 grid-cols-[1fr_auto_1fr] items-center bg-cream pl-4 pr-2.5">
      <div className="flex items-center gap-3">
        <Link href="/me" aria-label="내 정보" className="flex size-9 items-end justify-center overflow-hidden rounded-full bg-sky text-navy">
          <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden>
            <path d="M12 5a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM3.5 23a8.5 8.5 0 0 1 17 0z" fill="currentColor" />
          </svg>
        </Link>
        <Suspense fallback={null}>
          <NavMenu className="hidden md:flex" />
        </Suspense>
      </div>
      <Link href="/" aria-label="MOA 홈">
        <Logo />
      </Link>
      <Link
        href="/notifications"
        aria-label={hasUnread ? "알림, 안 읽은 알림 있음" : "알림"}
        className="relative flex size-11 items-center justify-center justify-self-end text-navy"
      >
        <Icon name="bell" />
        {hasUnread && <span className="absolute right-2.5 top-[9px] size-[9px] rounded-full bg-danger shadow-[0_0_0_2px_var(--color-cream)]" />}
      </Link>
    </header>
  );
}
