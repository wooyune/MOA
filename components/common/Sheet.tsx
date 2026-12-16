"use client";

import { createPortal } from "react-dom";
import { useEffect, useId, type ReactNode } from "react";
import Icon from "./Icon";

type Props = {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** 제목 오른쪽 (배지 등) */
  aside?: ReactNode;
  children: ReactNode;
  /** 아래 고정 버튼 줄 */
  footer?: ReactNode;
  /** PC 팝업 폭 (기본 440) */
  wide?: boolean;
  /** 위에 다른 시트가 겹칠 때 */
  z?: "z-50" | "z-[60]" | "z-[70]";
};

/**
 * C-01 아래에서 올라오는 시트. 모바일은 바텀시트, PC(768px 이상)는 가운데 팝업(440).
 * 바깥 누르기·Esc·닫기 버튼으로 닫힙니다.
 */
export default function Sheet({ open, onClose, title, aside, children, footer, wide, z = "z-50" }: Props) {
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  // body로 빼서 그려요: 바텀시트처럼 transform이 걸린 부모 안에서 열어도 화면 전체를 덮게.
  // 포털도 React 이벤트는 부모로 올라가서, 끌기 같은 부모 동작이 움직이지 않게 막아요
  const node = (
    <div className={`fixed inset-0 ${z} flex items-end justify-center bg-ink/40 md:items-center md:px-6`} onClick={onClose} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onPointerCancel={stop}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? id : undefined}
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[92dvh] w-full flex-col rounded-t-sheet bg-surface shadow-[0_-8px_28px_rgba(31,42,68,0.14)] md:max-h-[86dvh] md:rounded-card ${wide ? "md:max-w-[640px]" : "md:max-w-[440px]"}`}
      >
        <span aria-hidden className="mx-auto mt-2.5 h-[5px] w-11 shrink-0 rounded-full bg-border md:hidden" />
        {title && (
          <div className="flex shrink-0 items-center gap-2 px-5 pb-2 pt-3 md:pt-5">
            <h2 id={id} className="min-w-0 flex-1 text-subtitle font-bold">
              {title}
            </h2>
            {aside}
            <button type="button" onClick={onClose} aria-label="닫기" className="-mr-2 flex size-10 items-center justify-center text-sub">
              <Icon name="close" size={20} />
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer && <div className="shrink-0 border-t border-line px-5 pb-[calc(14px+env(safe-area-inset-bottom))] pt-3 md:pb-5">{footer}</div>}
      </div>
    </div>
  );
  return typeof document === "undefined" ? node : createPortal(node, document.body);
}
