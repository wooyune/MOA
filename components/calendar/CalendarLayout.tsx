"use client";

import type { ReactNode } from "react";
import { useIsPC, useIsShort } from "@/lib/useMedia";
import BottomSheet, { type SheetSnap } from "./BottomSheet";

type Props = {
  /** 왼쪽(모바일은 위) 캘린더 */
  calendar: ReactNode;
  /** 캘린더 아래 (다가오는 모임 등) */
  below?: ReactNode;
  /** 시간표 머리: 날짜 제목 + 버튼 */
  header: ReactNode;
  /** 시간표 */
  children: ReactNode;
  /** 시간표 아래 고정 줄 */
  footer?: ReactNode;
  snap?: SheetSnap;
  onSnapChange?: (s: SheetSnap) => void;
  /** 모바일에서 시트를 띄울 높이 (하단 탭 64, 모임방 주 버튼 자리 등) */
  bottom?: number;
  coverTab?: boolean;
  /** 모바일 시트 접힘 높이 (머리가 두 줄인 홈은 더 높게) */
  collapsedHeight?: number;
  /** PC 왼쪽 폭 비율 */
  pcHeight?: string;
};

/**
 * 반응형 틀 (C-01). 모바일은 위에 월 캘린더, 아래 바텀시트에 시간표.
 * PC(768px 이상)는 시트 없이 왼쪽 캘린더, 오른쪽 시간표를 나란히.
 */
export default function CalendarLayout({ calendar, below, header, children, footer, snap, onSnapChange, bottom = 64, coverTab = true, collapsedHeight, pcHeight = "calc(100dvh - 180px)" }: Props) {
  const pc = useIsPC();
  const short = useIsShort();
  if (pc) {
    return (
      <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(340px,1fr)] gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          {calendar}
          {below}
        </div>
        <section aria-label="시간표" className="flex flex-col rounded-card bg-surface shadow-[0_0_0_1px_var(--color-line)]" style={{ height: pcHeight, minHeight: 480 }}>
          <div className="shrink-0 px-5 pb-3 pt-5">{header}</div>
          <div data-scroll className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
            {children}
          </div>
          {footer && <div className="shrink-0 border-t border-line px-5 py-3">{footer}</div>}
        </section>
      </div>
    );
  }
  const collapsed = collapsedHeight ?? (short ? 150 : 176);
  return (
    <>
      <div className="flex flex-col gap-4" style={{ paddingBottom: collapsed + 12 }}>
        {calendar}
        {below}
      </div>
      <BottomSheet header={header} footer={footer} snap={snap} onSnapChange={onSnapChange} bottom={bottom} coverTab={coverTab} collapsedHeight={collapsed}>
        {children}
      </BottomSheet>
    </>
  );
}
