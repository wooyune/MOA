"use client";

import { useState } from "react";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import { dateLabel, type DateStr } from "@/lib/time";
import MiniCalendar from "./MiniCalendar";

/**
 * 시간표 머리의 날짜 제목. 누르면 작은 달력이 열려 다른 날로 바로 바꿔요.
 * (시트를 전체로 펼친 채로도 날짜를 바꿀 수 있어서 위 캘린더까지 내려갈 필요가 없음)
 */
export default function DatePickTitle({ value, onChange, min, max }: { value: DateStr; onChange: (d: DateStr) => void; min?: DateStr; max?: DateStr }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`${dateLabel(value)}, 날짜 바꾸기`} className="-ml-1 flex min-h-8 items-center gap-0.5 rounded-md px-1 text-subtitle font-bold active:bg-fill">
        {dateLabel(value)}
        <Icon name="down" size={18} className="text-sub" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="날짜 고르기" z="z-[60]">
        <div className="pb-2">
          <MiniCalendar
            value={value}
            min={min}
            max={max}
            onChange={(d) => {
              onChange(d);
              setOpen(false);
            }}
          />
        </div>
      </Sheet>
    </>
  );
}
