"use client";

import { weekCellItems, type EventRow } from "@/lib/schedule";
import { eventColor } from "@/lib/eventColors";
import { addDays, hhmm, today, WEEKDAYS, type DateStr } from "@/lib/time";

/** H-01 주 보기: 7일이 한 줄, 날짜마다 일정 1~2개(시간 없는 일정 먼저). 확정 모임은 늘 보이고, 넘치는 내 일정은 "+N" */
export default function WeekView({
  start,
  events,
  dayOffs,
  selected,
  onSelect,
}: {
  start: DateStr;
  events: EventRow[];
  dayOffs: DateStr[];
  selected: DateStr;
  onSelect: (d: DateStr) => void;
}) {
  const t = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="grid grid-cols-7 gap-1">
      {days.map((d, i) => {
        const { items, more } = weekCellItems(events, d);
        const off = dayOffs.includes(d);
        return (
          <button
            key={d}
            type="button"
            onClick={() => onSelect(d)}
            aria-pressed={selected === d}
            className={`flex min-h-[132px] flex-col items-stretch gap-1 rounded-md p-1 text-left md:min-h-[180px] ${
              d === t ? "bg-lime" : off ? "bg-fill" : "bg-surface shadow-[inset_0_0_0_1px_var(--color-line)]"
            } ${selected === d ? "shadow-[inset_0_0_0_2px_var(--color-navy)]" : ""}`}
          >
            <span className={`text-center text-caption ${i === 0 ? "text-danger-text" : "text-sub"}`}>{WEEKDAYS[i]}</span>
            <span className="text-center text-sm font-bold">{Number(d.slice(8))}</span>
            {off && <span className="text-center text-[10px] font-bold text-gray-text">불가</span>}
            {items.map(({ event, seg }) => (
              <span
                key={event.id + (seg ? seg.occurrence + seg.start : "")}
                className={`rounded-xs px-1 py-0.5 text-[10px] font-bold leading-tight ${event.kind === "meeting" ? "bg-navy text-white" : `${eventColor(event.color).chip} text-ink`}`}
              >
                {seg && <span className="block font-semibold tabular-nums opacity-80">{hhmm(event.start_min)}</span>}
                <span className="line-clamp-2">{event.title}</span>
              </span>
            ))}
            {more > 0 && <span className="text-center text-[10px] font-bold text-sub">+{more}</span>}
          </button>
        );
      })}
    </div>
  );
}
