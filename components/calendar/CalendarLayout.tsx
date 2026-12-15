"use client";

import type { ReactNode } from "react";
import { PC_QUERY, useMediaQuery } from "@/lib/useMediaQuery";
import BottomSheet, { type SheetSnap } from "./BottomSheet";

type Props = {
  /** 위(모바일) / 왼쪽(PC): 월 캘린더 */
  calendar: ReactNode;
  /** 캘린더 아래에 붙는 것 (홈의 "다가오는 모임" 등) */
  belowCalendar?: ReactNode;
  /** 시간표 위 머리: 날짜 제목 + 버튼 ([종일 불가능] [+ 일정 추가] 등) */
  sheetHeader: ReactNode;
  /** 시간표 (Timetable) */
  timetable: ReactNode;
  snap?: SheetSnap;
  onSnapChange?: (snap: SheetSnap) => void;
  /** 하단 탭이 없는 화면(모임방 상세)은 false */
  tabBar?: boolean;
  /** 모바일 시트 아래 고정 버튼 자리 (모임방 상세의 주 버튼) */
  sheetFooter?: ReactNode;
};

/**
 * C-01 캘린더 + 시간표 반응형 틀 (홈, 모임방 시간 입력, 친구 시간표 공통).
 * - 모바일: 위에 월 캘린더, 아래 바텀시트(접힘·중간·전체)에 시간표
 * - PC(768px 이상): 시트 없이 왼쪽 캘린더, 오른쪽 시간표 카드
 */
export default function CalendarLayout({ calendar, belowCalendar, sheetHeader, timetable, snap, onSnapChange, tabBar = true, sheetFooter }: Props) {
  const pc = useMediaQuery(PC_QUERY);

  if (pc) {
    return (
      <div className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-6 px-8 py-6">
        <div className="flex min-w-0 flex-col gap-6">
          {calendar}
          {belowCalendar}
        </div>
        <section
          aria-label="시간표"
          className="sticky top-[72px] flex h-[calc(100dvh-104px)] min-h-[480px] flex-col rounded-card bg-surface px-[18px] pt-4 shadow-[0_0_0_1px_var(--color-line)]"
        >
          <div className="shrink-0 pb-3">{sheetHeader}</div>
          <div className="flex min-h-0 flex-1 flex-col">{timetable}</div>
        </section>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-4 px-4 pb-[200px] pt-2 [@media(max-height:739px)]:pb-[170px]">
        {calendar}
        {belowCalendar}
      </div>
      <BottomSheet header={sheetHeader} snap={snap} onSnapChange={onSnapChange} tabBar={tabBar} footer={sheetFooter}>
        {timetable}
      </BottomSheet>
    </>
  );
}
