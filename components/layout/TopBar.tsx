"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import Icon from "@/components/common/Icon";

/** 상세 화면 위쪽 바: 뒤로 가기 + 제목 + 오른쪽 버튼. 모바일은 헤더 대신, PC는 헤더 아래에 보임 */
export default function TopBar({ title, sub, right, onBack, backHref, hideBack }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; onBack?: () => void; backHref?: string; /** 돌아갈 곳이 없는 화면(게스트) */ hideBack?: boolean }) {
  const router = useRouter();
  const back = () => {
    if (onBack) return onBack();
    if (backHref) return router.push(backHref);
    if (window.history.length > 1) router.back();
    else router.push("/");
  };
  return (
    <div className="sticky top-0 z-20 flex min-h-14 items-center gap-1 bg-cream pl-1.5 pr-3 pt-[env(safe-area-inset-top)] md:static md:pt-2">
      {!hideBack && (
        <button type="button" onClick={back} aria-label="뒤로" className="flex size-11 shrink-0 items-center justify-center text-ink">
          <Icon name="back" size={22} />
        </button>
      )}
      <div className={`min-w-0 flex-1 ${hideBack ? "pl-2.5" : ""}`}>
        {title && <h1 className="truncate text-subtitle font-bold">{title}</h1>}
        {sub && <div className="truncate text-caption font-normal text-sub">{sub}</div>}
      </div>
      {right}
    </div>
  );
}
