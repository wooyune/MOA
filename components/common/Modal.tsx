"use client";

import { createPortal } from "react-dom";
import { useEffect, useId, useRef, type ReactNode } from "react";
import Button from "./Button";

type Action = {
  label: string;
  onClick: () => void;
  /** 위험한 동작(삭제·나가기·내보내기·탈퇴)은 빨간색 */
  danger?: boolean;
  /** 버튼 3개 팝업에서 두 번째 선택지를 연한 색으로 */
  soft?: boolean;
  /** 처리하는 중: 빙글이 + 다시 못 누름 */
  busy?: boolean;
};

type Props = {
  open: boolean;
  title: string;
  description?: ReactNode;
  /** 버튼 2개: [취소] + 동작 이름 버튼. 버튼 3개: 선택지 2개 + 취소(세로로 쌓음) */
  actions: Action[];
  cancelLabel?: string;
  onClose: () => void;
  /** 버튼 이름이 길 때: 행동이 하나여도 세로로 쌓음 */
  stack?: boolean;
};

/**
 * C-01 확인 팝업.
 * 규칙: 버튼은 [취소]와 동작 이름 버튼([삭제] [나가기] [확정] …). 위험한 동작은 빨간색.
 */
export default function Modal({ open, title, description, actions, cancelLabel = "취소", onClose, stack }: Props) {
  const titleId = useId();
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    boxRef.current?.querySelector<HTMLElement>("button")?.focus();
    return () => prev?.focus();
  }, [open]);

  if (!open) return null;
  const stacked = stack || actions.length > 1;

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  // 확인 팝업은 늘 맨 위 (시트도 body로 빠지므로 z를 더 높게), 부모 끌기 동작으로 이벤트가 새지 않게
  const node = (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/40 px-6"
      onClick={onClose}
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div
        ref={boxRef}
        role="dialog"
        tabIndex={-1} // 글자를 눌러도 초점이 창 안에 남아 Esc가 듣게
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[88dvh] w-full max-w-[340px] overflow-y-auto rounded-card bg-cream px-[18px] outline-none pb-[18px] pt-[22px] shadow-[0_16px_40px_rgba(31,42,68,0.18)]"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="text-subtitle font-bold">
          {title}
        </h2>
        {description && <div className="mt-2 text-[13px] leading-normal text-sub">{description}</div>}
        {stacked ? (
          <div className="mt-4 flex flex-col gap-2">
            {actions.map((a, i) => (
              <Button key={a.label} size="lg" block loading={a.busy} variant={a.danger ? "danger" : a.soft || i > 0 ? "soft" : "primary"} onClick={a.onClick}>
                {a.label}
              </Button>
            ))}
            <button type="button" onClick={onClose} className="h-11 text-body font-semibold text-sub">
              {cancelLabel}
            </button>
          </div>
        ) : (
          <div className="mt-4 flex gap-2">
            <Button variant="ghost" block onClick={onClose}>
              {cancelLabel}
            </Button>
            {actions.map((a) => (
              <Button key={a.label} loading={a.busy} variant={a.danger ? "danger" : "primary"} block onClick={a.onClick}>
                {a.label}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
  return typeof document === "undefined" ? node : createPortal(node, document.body);
}
