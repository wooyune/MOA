"use client";

import { createPortal } from "react-dom";
import { useEffect, useId, useRef, type ReactNode } from "react";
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
  /**
   * 긴 입력·목록 화면: 모바일은 바텀시트 대신 전체 화면 칸(← 뒤로, 휴대폰 뒤로 가기로 닫힘, 하단 탭 가림).
   * PC는 똑같이 가운데 팝업(넓게)
   */
  full?: boolean;
};

// 전체 화면 칸(full): 열려 있는 칸의 id. 뒤로 가기는 맨 위 칸만 닫아요
const fullStack: string[] = [];
const onTop = (id: string) => (history.state as { moaSheet?: string } | null)?.moaSheet === id;

export default function Sheet({ open, onClose, title, aside, children, footer, wide, z = "z-50", full }: Props) {
  const id = useId();
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  // 전체 화면 칸: history 한 칸을 쌓아 휴대폰 뒤로 가기로 닫히게 (기록 검색 칸과 같은 방식).
  // 개발 모드에서 effect가 두 번 돌아도 한 칸만 쌓고, 버튼으로 닫으면 쌓은 칸을 되돌려요
  useEffect(() => {
    if (!open || !full) return;
    if (!onTop(id)) history.pushState({ moaSheet: id }, "");
    fullStack.push(id);
    const onPop = () => {
      if (fullStack[fullStack.length - 1] === id && !onTop(id)) closeRef.current();
    };
    window.addEventListener("popstate", onPop);
    document.body.dataset.sheet = "full";
    return () => {
      window.removeEventListener("popstate", onPop);
      fullStack.splice(fullStack.lastIndexOf(id), 1);
      setTimeout(() => {
        if (fullStack.includes(id)) return; // 다시 그려졌음(개발 모드)
        if (!fullStack.length) delete document.body.dataset.sheet;
        if (onTop(id)) history.back(); // 버튼·저장으로 닫힘: 쌓은 칸 되돌리기 (아래 칸은 onTop이라 안 닫힘)
      }, 0);
    };
  }, [open, full, id]);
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
    <div className={`fixed inset-0 ${z} flex items-end justify-center bg-ink/40 md:items-center md:px-6`} onClick={() => (full ? closeRef.current() : onClose())} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onPointerCancel={stop}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? id : undefined}
        onClick={(e) => e.stopPropagation()}
        className={`flex w-full flex-col bg-surface md:max-h-[86dvh] md:rounded-card md:shadow-[0_-8px_28px_rgba(31,42,68,0.14)] ${
          full ? "h-dvh pt-[env(safe-area-inset-top)] md:h-auto md:pt-0" : "max-h-[92dvh] rounded-t-sheet shadow-[0_-8px_28px_rgba(31,42,68,0.14)]"
        } ${wide || full ? "md:max-w-[640px]" : "md:max-w-[440px]"}`}
      >
        {!full && <span aria-hidden className="mx-auto mt-2.5 h-[5px] w-11 shrink-0 rounded-full bg-border md:hidden" />}
        {full && (
          <div className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-2 md:hidden">
            <button type="button" onClick={onClose} aria-label="뒤로" className="flex size-11 items-center justify-center text-ink">
              <Icon name="back" size={22} />
            </button>
            <h2 id={id} className="min-w-0 flex-1 truncate text-subtitle font-bold">
              {title}
            </h2>
            {aside}
          </div>
        )}
        {title && (
          <div className={`shrink-0 items-center gap-2 px-5 pb-2 pt-3 md:pt-5 ${full ? "hidden md:flex" : "flex"}`}>
            <h2 id={full ? undefined : id} className="min-w-0 flex-1 text-subtitle font-bold">
              {title}
            </h2>
            {aside}
            <button type="button" onClick={onClose} aria-label="닫기" className="-mr-2 flex size-10 items-center justify-center text-sub">
              <Icon name="close" size={20} />
            </button>
          </div>
        )}
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 ${full ? "pt-4 md:pt-0" : ""}`}>{children}</div>
        {footer && <div className="shrink-0 border-t border-line px-5 pb-[calc(14px+env(safe-area-inset-bottom))] pt-3 md:pb-5">{footer}</div>}
      </div>
    </div>
  );
  return typeof document === "undefined" ? node : createPortal(node, document.body);
}
