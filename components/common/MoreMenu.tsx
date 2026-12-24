"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import Icon from "./Icon";

export type MenuItem = { label: string; onSelect: () => void; danger?: boolean; /** 이 항목 위에 선 */ divider?: boolean; /** 오른쪽 숫자 (새 글 수) */ count?: number };

/** C-01 ⋯ 메뉴. 위험한 항목은 맨 아래, 선으로 나누고 빨간색 */
/** plain: 헤더처럼 바탕 없는 버튼. mark: 오른쪽 위 navy 점(label에도 뜻을 적음) */
export default function MoreMenu({ items, label = "더보기", plain, mark }: { items: MenuItem[]; label?: string; plain?: boolean; mark?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const safe = items.filter((i) => !i.danger);
  const danger = items.filter((i) => i.danger);
  const row = (i: MenuItem) => (
    <Fragment key={i.label}>
      {i.divider && <div className="mx-2 my-1 h-px bg-line" />}
      <button
        type="button"
        role="menuitem"
        aria-label={i.count ? `${i.label}, 새 글 ${i.count}개` : undefined}
        onClick={() => {
          setOpen(false);
          i.onSelect();
        }}
        className={`flex h-11 items-center justify-between rounded-md px-3 text-left text-body ${i.danger ? "font-bold text-danger-text" : "font-medium text-ink"} hover:bg-fill`}
      >
        {i.label}
        {!!i.count && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-navy px-1.5 text-caption font-bold text-white">{i.count > 99 ? "99+" : i.count}</span>}
      </button>
    </Fragment>
  );

  return (
    <div ref={ref} className="relative" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
        className={`relative flex size-11 items-center justify-center text-navy ${plain ? "rounded-full" : "rounded-lg bg-fill"}`}
      >
        <Icon name="more" size={22} />
        {mark && <span className="absolute right-1.5 top-2 size-3 rounded-full border-2 border-cream bg-navy" />}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          className="absolute right-0 top-[52px] z-30 flex w-[220px] flex-col rounded-xl bg-surface p-1.5 shadow-[0_14px_36px_rgba(31,42,68,0.2),0_0_0_1px_var(--color-line)]"
        >
          {safe.map(row)}
          {danger.length > 0 && safe.length > 0 && <div className="mx-2 my-1 h-px bg-line" />}
          {danger.map(row)}
        </div>
      )}
    </div>
  );
}
