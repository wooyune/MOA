"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Icon from "@/components/common/Icon";

/**
 * H-01 모바일 상세 시간표: 홈 위에 덮는 전체 화면 칸.
 * 주소는 그대로 두고 history 한 칸을 쌓아서, 휴대폰 뒤로 가기로 닫혀요(홈의 날짜·스크롤은 그대로).
 */
export default function DayPanel({ open, onClose, header, strip, footer, children }: { open: boolean; onClose: () => void; header: ReactNode; /** 머리 아래 고정 줄 (기간·시간 없는 일정) */ strip?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  const pushed = useRef(false);

  useEffect(() => {
    if (!open) return;
    history.pushState({ moaPanel: true }, "");
    pushed.current = true;
    const onPop = () => {
      pushed.current = false;
      closeRef.current();
    };
    window.addEventListener("popstate", onPop);
    document.body.dataset.sheet = "full"; // 하단 탭 숨김
    return () => {
      window.removeEventListener("popstate", onPop);
      delete document.body.dataset.sheet;
      // 버튼으로 닫았으면 쌓아 둔 한 칸을 되돌려요
      if (pushed.current) {
        pushed.current = false;
        history.back();
      }
    };
  }, [open]);

  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="시간표" className="fixed inset-0 z-[35] flex flex-col bg-surface pt-[env(safe-area-inset-top)] md:hidden">
      <div className="flex shrink-0 items-start gap-1 border-b border-line py-2 pl-1 pr-4">
        <button type="button" aria-label="닫기" onClick={onClose} className="flex size-11 shrink-0 items-center justify-center">
          <Icon name="back" size={22} />
        </button>
        <div className="min-w-0 flex-1 pt-1">{header}</div>
      </div>
      {strip && <div className="shrink-0 border-b border-line px-4 py-2">{strip}</div>}
      <div data-scroll className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2">
        {children}
      </div>
      {footer && <div className="shrink-0 border-t border-line px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3">{footer}</div>}
    </div>
  );
}
