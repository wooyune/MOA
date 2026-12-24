"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

type ToastItem = { id: number; message: string; actionLabel?: string; onAction?: () => void };
type ShowToast = (message: string, action?: { label: string; onClick: () => void }) => void;

const ToastContext = createContext<ShowToast>(() => {});

/** 어디서든 useToast()("링크를 복사했어요") 처럼 씁니다. 되돌리기 버튼도 붙일 수 있어요. */
export function useToast() {
  return useContext(ToastContext);
}

/** C-01 토스트. 진한 남색 바탕, 3초 뒤 사라짐. 시트·팝업이 열린 채 저장에 실패해도 보이게 맨 위(z-90). 하단 탭 위(모바일) / 화면 아래 가운데(PC) */
export function ToastProvider({
  children,
  bottomClassName = "bottom-[76px] md:bottom-6",
}: {
  children: ReactNode;
  /** 토스트 높이. 기본은 하단 탭 위. 하단 탭이 없는 로그인·가입 화면은 큰 버튼 위로 올립니다. */
  bottomClassName?: string;
}) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const show = useCallback<ShowToast>((message, action) => {
    if (timer.current) clearTimeout(timer.current);
    seq.current += 1;
    setItem({ id: seq.current, message, actionLabel: action?.label, onAction: action?.onClick });
    timer.current = setTimeout(() => setItem(null), action ? 5000 : 3000);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className={`pointer-events-none fixed inset-x-3.5 z-[90] flex justify-center ${bottomClassName}`}>
        {item && (
          <div
            key={item.id}
            className="pointer-events-auto flex w-full max-w-[420px] items-center justify-between gap-3 rounded-xl bg-ink px-4 py-3.5 text-sm text-cream shadow-[0_10px_28px_rgba(31,42,68,0.28)]"
          >
            <span>{item.message}</span>
            {item.actionLabel && (
              <button
                type="button"
                className="shrink-0 px-0.5 py-1 font-bold text-lime"
                onClick={() => {
                  item.onAction?.();
                  setItem(null);
                }}
              >
                {item.actionLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export default ToastProvider;
