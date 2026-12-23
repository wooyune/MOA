"use client";

import { useState } from "react";
import MonthCalendar from "@/components/calendar/MonthCalendar";
import Icon from "@/components/common/Icon";
import type { RoomRow } from "@/lib/room";
import { monthStart, range, today, weekday, WEEKDAYS, type DateStr } from "@/lib/time";

type Props = { room: Pick<RoomRow, "range_start" | "range_end">; value: DateStr[]; onChange: (days: DateStr[]) => void };

/** 날짜만 맞추는 방에서 되는 날 고르기: 달력에서 하나씩, 또는 요일로 한꺼번에 */
export default function DayPicker({ room, value, onChange }: Props) {
  const t = today();
  const min = room.range_start > t ? room.range_start : t;
  const days = min <= room.range_end ? range(min, room.range_end) : [];
  const [month, setMonth] = useState(monthStart(days[0] ?? room.range_start));
  const on = new Set(value);
  const put = (list: DateStr[], add: boolean) => {
    const next = new Set(on);
    for (const d of list) {
      if (add) next.add(d);
      else next.delete(d);
    }
    onChange([...next].sort());
  };
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="요일로 한꺼번에 고르기" className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((w, i) => {
          const list = days.filter((d) => weekday(d) === i);
          const all = list.length > 0 && list.every((d) => on.has(d));
          return (
            <button
              key={w}
              type="button"
              aria-pressed={all}
              aria-label={`${w}요일 모두`}
              disabled={!list.length}
              onClick={() => put(list, !all)}
              className={`h-11 rounded-md text-[13px] font-bold disabled:text-faint ${all ? "bg-navy text-white" : "bg-sky-light text-ink"}`}
            >
              {w}
            </button>
          );
        })}
      </div>
      <MonthCalendar
        month={month}
        onMonthChange={setMonth}
        minMonth={monthStart(room.range_start)}
        maxMonth={monthStart(room.range_end)}
        showToday={false}
        onSelect={(d) => {
          if (d >= min && d <= room.range_end) put([d], !on.has(d));
        }}
        look={(d) => {
          if (d < min || d > room.range_end) return { disabled: true, className: "text-faint" };
          const ok = on.has(d);
          return {
            className: ok ? "bg-surface text-ink shadow-[inset_0_0_0_2px_var(--color-navy)]" : "bg-fill text-gray-text",
            corner: ok ? (
              <span className="flex size-4 items-center justify-center rounded-full bg-navy text-white">
                <Icon name="check" size={11} />
              </span>
            ) : undefined,
            label: ok ? "되는 날" : "안 되는 날",
          };
        }}
      />
    </div>
  );
}
