"use client";

import Icon from "@/components/common/Icon";
import { eventColor } from "@/lib/eventColors";
import type { EventRow, Segment } from "@/lib/schedule";
import { durationLabel, endLabel, hhmm } from "@/lib/time";

/** H-01 모바일 그날 [일정] 목록: 확정 모임과 내 일정을 시간순으로. 모임은 "모임" 배지 */
export default function DayList({
  segs,
  untimed,
  onOpenUntimed,
  off,
  onOpen,
  onAdd,
  onTimetable,
  onToggleOff,
}: {
  segs: Segment[];
  /** 시간 없는 일정 (맨 위) */
  untimed: EventRow[];
  onOpenUntimed: (ev: EventRow) => void;
  off: boolean;
  onOpen: (s: Segment) => void;
  onAdd: () => void;
  onTimetable: () => void;
  onToggleOff: () => void;
}) {
  const sorted = [...segs].sort((a, b) => a.start - b.start || a.end - b.end);
  return (
    <div className="flex flex-col gap-2">
      {off && (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-gray-strong bg-fill px-3.5 py-2.5">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-gray-text">하루 종일 불가능</span>
            <span className="block text-caption font-normal text-sub">모임방에서 이 날은 안 되는 날로 계산돼요</span>
          </span>
          <button type="button" onClick={onToggleOff} className="flex h-9 items-center rounded-full bg-surface px-3 text-[13px] font-bold shadow-[0_0_0_1px_var(--color-border)]">
            풀기
          </button>
        </div>
      )}
      {untimed.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="시간 없는 일정">
          {untimed.map((ev) => (
            <li key={ev.id}>
              <button type="button" onClick={() => onOpenUntimed(ev)} className="flex w-full items-center gap-3 rounded-xl bg-surface px-3.5 py-2.5 text-left shadow-[0_0_0_1px_var(--color-line)]">
                <span aria-hidden className={`w-1 self-stretch rounded-full ${ev.kind === "meeting" ? "bg-navy" : eventColor(ev.color).dot}`} />
                <span className="w-12 shrink-0 text-caption font-semibold text-sub">시간 없음</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    {ev.kind === "meeting" && <span className="shrink-0 rounded-xs bg-navy px-1.5 py-0.5 text-[11px] font-bold text-white">모임</span>}
                    <span className="truncate text-sm font-bold">{ev.title}</span>
                  </span>
                  <span className="block text-caption font-normal text-sub">{ev.kind === "meeting" ? (ev.meeting?.game ?? "확정된 모임") : ev.blocks_day ? "모임방에서 하루 종일 안 돼요" : "모임방에 영향 없음"}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {sorted.length === 0 && untimed.length === 0 && !off ? (
        <p className="flex min-h-14 items-center justify-center rounded-xl border border-dashed border-border text-sm font-semibold text-sub">이 날은 일정이 없어요</p>
      ) : sorted.length === 0 ? null : (
        <ul className="flex flex-col gap-2">
          {sorted.map((s) => {
            const meeting = s.event.kind === "meeting";
            const c = eventColor(s.event.color);
            return (
              <li key={`${s.event.id}-${s.occurrence}-${s.start}`}>
                <button
                  type="button"
                  onClick={() => onOpen(s)}
                  className={`flex w-full items-center gap-3 rounded-xl bg-surface px-3.5 py-2.5 text-left shadow-[0_0_0_1px_var(--color-line)] ${off ? "opacity-60" : ""}`}
                >
                  <span aria-hidden className={`w-1 self-stretch rounded-full ${meeting ? "bg-navy" : c.dot}`} />
                  <span className="w-12 shrink-0 text-sm font-bold tabular-nums">
                    {s.continued ? "00:00" : hhmm(s.event.start_min)}
                    <span className="block text-caption font-normal text-sub">~{endLabel(s.event.end_min, { short: true })}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      {meeting && <span className="shrink-0 rounded-xs bg-navy px-1.5 py-0.5 text-[11px] font-bold text-white">모임</span>}
                      <span className="truncate text-sm font-bold">{s.event.title || "제목 없음"}</span>
                    </span>
                    <span className="block truncate text-caption font-normal text-sub">
                      {durationLabel(s.event.end_min - s.event.start_min)}
                      {s.continued ? " · 전날부터" : ""}
                      {meeting && s.event.meeting ? ` · ${s.event.meeting.game}` : ""}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={onTimetable} className="flex h-11 flex-1 items-center justify-center gap-1 rounded-lg bg-surface text-sm font-bold shadow-[0_0_0_1px_var(--color-border)]">
          시간표 보기
          <Icon name="forward" size={16} />
        </button>
        <button type="button" onClick={onAdd} className="flex h-11 flex-1 items-center justify-center gap-1 rounded-lg bg-navy text-sm font-bold text-white">
          <Icon name="plus" size={16} className="text-lime" />
          일정 추가
        </button>
      </div>
    </div>
  );
}
