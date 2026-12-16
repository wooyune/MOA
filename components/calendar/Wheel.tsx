"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

const ROW = 40; // 휠 한 줄 높이(px)

/** 휠 여러 개를 나란히 담는 틀 (가운데 고른 줄 포함) */
export function WheelPanel({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex gap-1 rounded-xl bg-surface px-2 shadow-[inset_0_0_0_1px_var(--color-line)]">
      {/* 가운데 고른 줄 */}
      <span aria-hidden className="pointer-events-none absolute inset-x-2 top-[80px] h-10 rounded-lg bg-fill" />
      {children}
    </div>
  );
}

/**
 * 휠 한 칸: 위아래로 굴려 가운데 줄에 멈춘 값을 고릅니다. 줄을 눌러도 그 값으로 가요.
 * 키보드는 ↑↓.
 */
export default function Wheel({ items, index, onPick, label, className = "" }: { items: string[]; index: number; onPick: (i: number) => void; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moving = useRef(false);

  // 처음 열 때는 바로 그 자리로
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = index * ROW;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 바깥에서 값이 바뀌면(빠른 선택, 다음 날 자동 등) 따라 굴러감
  useEffect(() => {
    const el = ref.current;
    if (!el || moving.current) return;
    if (Math.round(el.scrollTop / ROW) !== index) el.scrollTo({ top: index * ROW, behavior: "smooth" });
  }, [index]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const settle = () => {
    const el = ref.current;
    if (!el) return;
    moving.current = false;
    const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ROW)));
    if (i !== index) onPick(i);
    else if (Math.abs(el.scrollTop - i * ROW) > 1) el.scrollTo({ top: i * ROW, behavior: "smooth" });
  };

  return (
    <div className={`relative h-[200px] min-w-0 flex-1 ${className}`}>
      <div
        ref={ref}
        role="listbox"
        aria-label={label}
        tabIndex={0}
        onScroll={() => {
          moving.current = true;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(settle, 110);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const i = Math.max(0, Math.min(items.length - 1, index + (e.key === "ArrowDown" ? 1 : -1)));
            if (i !== index) onPick(i);
          }
        }}
        className="relative z-[1] h-full snap-y snap-mandatory overflow-y-auto overscroll-contain py-[80px] outline-none [scrollbar-width:none] focus-visible:shadow-[inset_0_0_0_2px_var(--color-navy)] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((t, i) => (
          <button
            key={t}
            type="button"
            role="option"
            aria-selected={i === index}
            tabIndex={-1}
            onClick={() => ref.current?.scrollTo({ top: i * ROW, behavior: "smooth" })}
            className={`flex h-10 w-full snap-center items-center justify-center text-subtitle transition-colors ${i === index ? "font-bold text-ink" : "font-medium text-faint"}`}
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

