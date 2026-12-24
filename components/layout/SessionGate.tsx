"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { rememberNext, TERMS_VERSION } from "@/lib/auth";
import { useSession } from "@/lib/session";
import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";
import Skeleton from "@/components/common/Skeleton";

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
  const target = session.loading || (session.failed && !session.user) ? null : needsOnboarding(session);

  useEffect(() => {
    if (!target) return;
    if (pathname !== "/") rememberNext(pathname + window.location.search);
    router.replace(target === "/login" ? `/login?next=${encodeURIComponent(pathname)}` : target);
  }, [target, pathname, router]);

  if (session.failed && !session.user && !session.loading)
    return <EmptyState title="내 정보를 불러오지 못했어요" description="인터넷 연결을 확인하고 다시 시도해 주세요" action={<Button variant="soft" onClick={() => void session.refresh()}>다시 시도</Button>} />;

  if (session.loading || target) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-6" aria-busy="true" aria-label="불러오는 중">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-64 w-full rounded-card" />
        <Skeleton className="h-14 w-full rounded-xl" />
        <Skeleton className="h-14 w-full rounded-xl" />
      </div>
    );
  }
  return <>{children}</>;
}
