"use client";

import Icon from "@/components/common/Icon";
import { eventColor } from "@/lib/eventColors";
import { elapsedLabel, isNavyMeeting, lengthOf, periodOn, periodRangeLabel, type EventRow, type Segment } from "@/lib/schedule";
import { DAY, durationLabel, endLabel, hhmm, type DateStr } from "@/lib/time";

/** 기간 일정 한 줄: "7.20 ~ 7.23 · 2일차 / 4일", 시간이 있으면 걸리는 시간으로 "7.20 ~ 7.23 · 총 3일 4시간" */
export function periodText(ev: EventRow, date: DateStr) {
  if (!ev.all_day) return `${periodRangeLabel(ev)} · ${elapsedLabel(lengthOf(ev))}`;
  const p = periodOn(ev, date);
  return `${periodRangeLabel(ev)}${p ? ` · ${p.nth}일차 / ${p.total}일` : ""}`;
}

const CARD = "flex w-full items-center gap-3 rounded-xl bg-surface px-3.5 py-2.5 text-left shadow-[0_0_0_1px_var(--color-line)]";
const MeetingBadge = () => <span className="shrink-0 rounded-xs bg-navy px-1.5 py-0.5 text-[11px] font-bold text-white">모임</span>;

/** H-01 모바일 그날 [일정] 목록: 시간 없는 일정 → 이날 시작하는 일정 → 이전 날짜에서 이어지는 일정 */
export default function DayList({
  date,
  segs,
  untimed,
  onOpenUntimed,
  onOpen,
  onAdd,
  onTimetable,
}: {
  date: DateStr;
  segs: Segment[];
  /** 시간 없는 일정 (맨 위) */
  untimed: EventRow[];
  onOpenUntimed: (ev: EventRow) => void;
  onOpen: (s: Segment) => void;
  onAdd: () => void;
  onTimetable: () => void;
}) {
  const sorted = [...segs].sort((a, b) => a.start - b.start || a.end - b.end);
  const row = (s: Segment) => {
    const ev = s.event;
    const meeting = ev.kind === "meeting";
    const period = !!ev.period_end_min;
    const over = !s.continued && !period && ev.end_min > DAY;
    return (
      <li key={`${ev.id}-${s.occurrence}-${s.start}`}>
        <button type="button" onClick={() => onOpen(s)} className={CARD}>
          <span aria-hidden className={`w-1 self-stretch rounded-full ${isNavyMeeting(ev) ? "bg-navy" : eventColor(ev.color).dot}`} />
          <span className="w-12 shrink-0 text-sm font-bold tabular-nums">
            {period && s.continued ? (s.end === DAY ? "종일" : hhmm(s.end)) : s.continued ? "00:00" : hhmm(ev.start_min)}
            {period ? (
              !(s.continued && s.end === DAY) && <span className="block text-caption font-normal text-sub">{s.continued ? "까지" : "부터"}</span>
            ) : (
              <span className="block text-caption font-normal text-sub">~{endLabel(ev.end_min, { short: true })}</span>
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              {meeting && <MeetingBadge />}
              <span className="truncate text-sm font-bold">{ev.title || "제목 없음"}</span>
            </span>
            <span className="block truncate text-caption font-normal text-sub">
              {period ? periodText(ev, date) : `${over || s.continued ? elapsedLabel(lengthOf(ev)) : durationLabel(lengthOf(ev))}${over ? " · 다음 날 종료" : s.continued ? " · 전날부터" : ""}`}
              {meeting && ev.meeting ? ` · ${ev.meeting.game}` : ""}
            </span>
          </span>
        </button>
      </li>
    );
  };
  const own = sorted.filter((s) => !s.continued);
  const carried = sorted.filter((s) => s.continued);
  return (
    <div className="flex flex-col gap-2">
      {untimed.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="시간 없는 일정">
          {untimed.map((ev) => (
            <li key={ev.id}>
              <button type="button" onClick={() => onOpenUntimed(ev)} className={CARD}>
                <span aria-hidden className={`w-1 self-stretch rounded-full ${isNavyMeeting(ev) ? "bg-navy" : eventColor(ev.color).dot}`} />
                <span className="w-12 shrink-0 text-caption font-semibold text-sub">{ev.period_end_min ? "종일" : "시간 없음"}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    {ev.kind === "meeting" && <MeetingBadge />}
                    <span className="truncate text-sm font-bold">{ev.title}</span>
                  </span>
                  <span className="block text-caption font-normal text-sub">
                    {ev.kind === "meeting" ? (ev.meeting?.game ?? "확정된 모임") : `${ev.period_end_min ? `${periodText(ev, date)} · ` : ""}${ev.blocks_day ? "모임 불가능" : "모임방에 영향 없음"}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {own.length > 0 ? (
        <ul className="flex flex-col gap-2">{own.map(row)}</ul>
      ) : untimed.length === 0 ? (
        <p className="flex min-h-14 items-center justify-center rounded-xl border border-dashed border-border text-sm font-semibold text-sub">이 날은 {carried.length ? "시작하는 " : ""}일정이 없어요</p>
      ) : null}
      {carried.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="이전 날짜에서 이어지는 일정">
          <h3 className="pt-1 text-caption font-bold text-sub">이전 날짜에서 이어지는 일정</h3>
          <ul className="flex flex-col gap-2">{carried.map(row)}</ul>
        </section>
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
