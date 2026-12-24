"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { createPortal } from "react-dom";
import CategorySheet from "@/components/calendar/CategorySheet";
import MoreMenu from "@/components/common/MoreMenu";
import Avatar from "@/components/common/Avatar";
import Icon from "@/components/common/Icon";
import Logo from "@/components/common/Logo";
import { useFeatures } from "@/lib/features";
import { screenOf } from "@/lib/feedback";
import { isDetail } from "@/lib/nav";
import { useSession } from "@/lib/session";
import NavMenu from "./NavMenu";

// C-01 헤더: 왼쪽 내 프로필(→ 내 정보), 가운데 로고, 오른쪽 알림(→ 알림창) + ⋯(카테고리 관리, 평소 플레이 가능 시간, 새 소식, 도움말, 의견 보내기)
// PC(768px 이상)는 프로필 옆에 메뉴가 붙음. 모바일 상세 화면에서는 숨기고 화면의 위쪽 바를 씀
export default function Header() {
  const pathname = usePathname();
  const { user, profile, unread } = useSession();
  const hasUnread = unread > 0;
  const router = useRouter();
  const features = useFeatures();
  const [categories, setCategories] = useState(false);
  return (
    <header
      className={`sticky top-0 z-30 h-[calc(56px+env(safe-area-inset-top))] grid-cols-[1fr_auto_1fr] items-center bg-cream pl-4 pr-2.5 pt-[env(safe-area-inset-top)] md:grid md:border-b md:border-line md:px-6 ${
        isDetail(pathname) ? "hidden" : "grid"
      }`}
    >
      <div className="flex items-center gap-3">
        <Link href="/me" aria-label="내 정보" className="rounded-full">
          <Avatar profile={profile} size={36} />
        </Link>
        <NavMenu className="hidden md:flex" />
      </div>
      <Link href="/" aria-label="MOA 홈">
        <Logo />
      </Link>
      <div className="flex items-center justify-self-end">
        <Link href="/notifications" aria-label={hasUnread ? "알림, 안 읽은 알림 있음" : "알림"} className="relative flex size-11 items-center justify-center text-navy">
          <Icon name="bell" />
          {hasUnread && <span className="absolute right-2.5 top-[9px] size-[9px] rounded-full bg-danger shadow-[0_0_0_2px_var(--color-cream)]" />}
        </Link>
        <MoreMenu
          plain
          label={features.news ? "메뉴, 새 소식 있음" : "메뉴"}
          mark={features.news > 0}
          items={[
            { label: "카테고리 관리", onSelect: () => setCategories(true) },
            { label: "평소 플레이 가능 시간", onSelect: () => router.push("/me?routine=1") },
            ...(features.on("news") ? [{ label: "새 소식", divider: true, count: features.news, onSelect: () => router.push("/news") }] : []),
            { label: "도움말", divider: !features.on("news"), onSelect: () => router.push("/help") },
            ...(features.on("feedback") ? [{ label: "의견 보내기", onSelect: () => router.push(`/feedback?from=${screenOf(pathname)}`) }] : []),
          ]}
        />
      </div>
      {/* 헤더(sticky z-30) 밖에 띄워야 하단 탭 위로 올라옴 */}
      {categories && user && createPortal(<CategorySheet key={user.id} onClose={() => setCategories(false)} />, document.body)}
    </header>
  );
}
