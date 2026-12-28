"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import Icon from "@/components/common/Icon";
import Logo from "@/components/common/Logo";
import type { AdminTab } from "@/lib/admin";
import SameUser from "./SameUser";

/** 운영자 화면 틀. PC는 왼쪽 메뉴, 모바일은 위쪽 가로 메뉴 */
export default function AdminShell({ uid, tabs, current, children }: { uid: string; tabs: readonly AdminTab[]; current: string; children: ReactNode }) {
  return (
    <SameUser uid={uid}>
      <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
        <div className="sticky top-0 z-30 flex flex-col border-b border-line bg-cream pt-[env(safe-area-inset-top)] md:h-dvh md:w-56 md:shrink-0 md:border-b-0 md:border-r md:p-4">
          <div className="flex h-14 items-center justify-between px-4 md:px-2">
            <span className="flex items-center gap-2">
              <Logo />
              <span className="rounded-xs bg-fill px-1.5 py-0.5 text-caption font-bold">운영</span>
            </span>
            <Link href="/" className="flex h-11 items-center text-[13px] font-bold text-navy md:hidden">
              앱으로 가기
            </Link>
          </div>
          <nav aria-label="운영자 메뉴" className="flex gap-1 overflow-x-auto px-3 pb-2 md:mt-2 md:flex-col md:overflow-visible md:px-0">
            {tabs.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                aria-current={t.href === current ? "page" : undefined}
                className={`flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-body font-semibold ${t.href === current ? "bg-sky-light text-ink" : "text-sub hover:bg-fill"}`}
              >
                <Icon name={t.icon} size={18} className={t.href === current ? "text-navy" : ""} />
                {t.label}
              </Link>
            ))}
          </nav>
          <Link href="/" className="mt-auto hidden h-11 items-center px-3 text-[13px] font-bold text-navy md:flex">
            앱으로 가기
          </Link>
        </div>
        <main className={`mx-auto ${current === "/admin" ? "max-w-5xl" : "max-w-3xl"} flex w-full min-w-0 flex-1 flex-col gap-6 px-4 pb-[calc(32px+env(safe-area-inset-bottom))] pt-5 md:px-8 md:pt-8`}>{children}</main>
      </div>
    </SameUser>
  );
}
