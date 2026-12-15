"use client";

import { useState } from "react";
import MonthCalendar from "./MonthCalendar";
import { monthStart, today, type DateStr } from "@/lib/time";

type Props = {
  /** 하나 고르기 */
  value?: DateStr | null;
  onChange?: (d: DateStr) => void;
  /** 여러 날 고르기 */
  values?: DateStr[];
  onToggle?: (d: DateStr) => void;
  /** 시작~끝 고르기 */
  range?: { start: DateStr | null; end: DateStr | null };
  min?: DateStr;
  max?: DateStr;
  initialMonth?: DateStr;
};

/** 시트 안 작은 달력 (H-02 날짜, 같은 시간 넣을 날 더 고르기, R-02 날짜 범위). 오늘은 라임, 고른 날은 네이비 */
export default function MiniCalendar({ value, onChange, values, onToggle, range, min, max, initialMonth }: Props) {
  const [month, setMonth] = useState(monthStart(initialMonth ?? value ?? range?.start ?? values?.[0] ?? today()));
  const t = today();
  return (
    <MonthCalendar
      size="sm"
      month={month}
      onMonthChange={setMonth}
      minMonth={min ? monthStart(min) : undefined}
      maxMonth={max ? monthStart(max) : undefined}
      showToday={false}
      look={(d) => {
        const off = (min && d < min) || (max && d > max);
        let on = false;
        let between = false;
        if (value) on = d === value;
        if (values) on = values.includes(d);
        if (range) {
          on = d === range.start || d === range.end;
          between = !!(range.start && range.end && d > range.start && d < range.end);
        }
        return {
          disabled: !!off,
          className: on ? "bg-navy text-white" : between ? "bg-sky-light" : d === t ? "bg-lime" : undefined,
        };
      }}
      onSelect={(d) => {
        onChange?.(d);
        onToggle?.(d);
      }}
    />
  );
}
