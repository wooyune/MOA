"use client";

import { Fragment, useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { rememberNext, TERMS_VERSION } from "@/lib/auth";
import { useSession } from "@/lib/session";
import { sessionStatus } from "@/lib/sessionStore";
import Skeleton from "@/components/common/Skeleton";
import SessionFailed from "./SessionFailed";

/** 가입이 덜 끝난 사람을 약관 → 닉네임 단계로 보냅니다. 그 전까지는 회색 칸을 보여줍니다. */
export function needsOnboarding(s: ReturnType<typeof useSession>) {
  if (!s.user) return "/login";
  if (!s.settings || s.settings.terms_version < TERMS_VERSION) return "/signup/terms";
  if (!s.profile?.nickname || !s.profile.tag) return "/signup/nickname";
  return null;
}

export default function SessionGate({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const status = sessionStatus(session);
  const target = status === "guest" || status === "member" ? needsOnboarding(session) : null;

  useEffect(() => {
    if (!target) return;
    if (pathname !== "/") rememberNext(pathname + window.location.search);
    router.replace(target === "/login" ? `/login?next=${encodeURIComponent(pathname)}` : target);
  }, [target, pathname, router]);

  if (status === "failed") return <SessionFailed />;

  if (status === "loading" || target) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-6" aria-busy="true" aria-label="불러오는 중">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-64 w-full rounded-card" />
        <Skeleton className="h-14 w-full rounded-xl" />
        <Skeleton className="h-14 w-full rounded-xl" />
      </div>
    );
  }
  // 계정이 바뀌면 화면이 들고 있던 목록·입력도 새로 시작
  return <Fragment key={session.user?.id}>{children}</Fragment>;
}
