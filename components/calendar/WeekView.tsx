"use client";

import Icon from "@/components/common/Icon";
import { isNavyMeeting, periodLines, weekCellItems, type EventRow } from "@/lib/schedule";
import { eventColor } from "@/lib/eventColors";
import { addDays, hhmm, today, WEEKDAYS, type DateStr } from "@/lib/time";

/**
 * H-01 주 보기: 7일이 한 줄, 날짜마다 일정 1~2개(시간 없는 일정 먼저). 확정 모임은 늘 보이고, 넘치는 내 일정은 "+N".
 * 시간이 있는 일정은 시작한 날에만. 시간 없는 기간 일정은 날짜 아래 이어진 막대
 */
export default function WeekView({
  start,
  events,
  isOff,
  selected,
  onSelect,
}: {
  start: DateStr;
  events: EventRow[];
  /** 온라인·오프라인 모두 불가능으로 정한 날 */
  isOff: (d: DateStr) => boolean;
  selected: DateStr;
  onSelect: (d: DateStr) => void;
}) {
  const t = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const bars = periodLines(events, start, 3);
  const lanes = Math.max(0, ...bars.map((b) => b.lane + 1));
  return (
    <div className="relative grid grid-cols-7 gap-1">
      {days.map((d, i) => {
        const { items, more } = weekCellItems(events, d);
        const off = isOff(d);
        const nth = bars.filter((b) => i >= b.from && i <= b.to).map((b) => b.event.title);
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
            <span className={`h-4 text-center text-caption leading-4 ${i === 0 ? "text-danger-text" : "text-sub"}`}>{WEEKDAYS[i]}</span>
            <span className="h-5 text-center text-sm font-bold leading-5">{Number(d.slice(8))}</span>
            {lanes > 0 && <span className="shrink-0" style={{ height: lanes * 22 - 4 }}>{nth.length > 0 && <span className="sr-only">{nth.join(", ")}</span>}</span>}
            {off && <span className="text-center text-[10px] font-bold text-gray-text">불가</span>}
            {items.map(({ event, timed }) => (
              <span
                key={event.id}
                className={`rounded-xs px-1 py-0.5 text-[10px] font-bold leading-tight ${isNavyMeeting(event) ? "bg-navy text-white" : `${eventColor(event.color).chip} text-ink`}`}
              >
                {timed && <span className="block font-semibold tabular-nums opacity-80">{hhmm(event.start_min)}</span>}
                <span className="line-clamp-2">
                  {event.kind === "meeting" && !isNavyMeeting(event) && <Icon name="room" size={11} label="모임" className="mr-0.5 inline align-[-2px] text-navy" />}
                  {event.title}
                </span>
              </span>
            ))}
            {more > 0 && <span className="text-center text-[10px] font-bold text-sub">+{more}</span>}
          </button>
        );
      })}
      {bars.map((b) => (
        <span
          key={b.event.id}
          aria-hidden
          className={`pointer-events-none absolute h-[18px] truncate px-1.5 text-[10px] font-bold leading-[18px] text-ink ${eventColor(b.event.color).chip} ${b.starts ? "rounded-l-xs" : ""} ${b.ends ? "rounded-r-xs" : ""}`}
          style={{ top: 48 + b.lane * 22, left: `calc(${(b.from / 7) * 100}% + ${b.starts ? 4 : 0}px)`, right: `calc(${((6 - b.to) / 7) * 100}% + ${b.ends ? 4 : 0}px)` }}
        >
          {b.event.title}
        </span>
      ))}
    </div>
  );
}
