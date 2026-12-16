"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Avatar from "@/components/common/Avatar";
import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";
import Icon from "@/components/common/Icon";
import Skeleton from "@/components/common/Skeleton";
import DatePickTitle from "@/components/calendar/DatePickTitle";
import CalendarLayout from "@/components/calendar/CalendarLayout";
import MonthCalendar, { Dots } from "@/components/calendar/MonthCalendar";
import Timetable from "@/components/calendar/Timetable";
import { fullName } from "@/lib/friends";
import type { Profile } from "@/lib/room";
import { segmentsOn, type EventRow } from "@/lib/schedule";
import { rpc } from "@/lib/supabase/client";
import { addDays, hhmm, monthStart, parseDate, shortDate, today, weekStart, WEEKDAYS, type DateStr } from "@/lib/time";

export type Visibility = "private" | "busy" | "title";
export type FriendCal = { visibility: Visibility; events: EventRow[]; day_offs: DateStr[] };

export const VIS_LABEL: Record<Visibility, string> = { private: "비공개", busy: "일정 있음만 공개", title: "제목까지 공개" };

export function useFriendCalendar(id: string | null) {
  const [cal, setCal] = useState<FriendCal | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    if (!id) return;
    setFailed(false);
    try {
      setCal(await rpc<FriendCal>("friend_calendar", { p_friend: id }));
    } catch {
      setFailed(true);
    }
  }, [id]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  return { cal, failed, reload: load };
}

export function PrivateNotice() {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-fill text-gray-strong">
        <Icon name="lock" size={26} />
      </span>
      <p className="text-subtitle font-bold">캘린더를 공개하지 않았어요</p>
      <p className="text-[13px] text-sub">모임방에서는 회색 불가능으로 보여요.</p>
    </div>
  );
}

const ROW = 20; // 30분

/** 에브리타임처럼 7일 시간표 (읽기 전용). 12:00부터 보이고 위아래로 스크롤 */
export function FriendWeek({ cal, start, height = 520 }: { cal: FriendCal; start: DateStr; height?: number }) {
  const t = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = 24 * ROW - 8;
  }, [start]);
  return (
    <div className="overflow-hidden rounded-card bg-surface shadow-[0_0_0_1px_var(--color-line)]">
      <div className="grid grid-cols-[36px_repeat(7,minmax(0,1fr))] border-b border-line">
        <span />
        {days.map((d, i) => (
          <span key={d} className={`flex flex-col items-center py-1.5 text-caption ${d === t ? "bg-lime font-bold" : ""} ${i === 0 ? "text-danger-text" : "text-sub"}`}>
            {WEEKDAYS[i]}
            <span className="text-sm font-bold text-ink">{Number(d.slice(8))}</span>
          </span>
        ))}
      </div>
      <div ref={ref} className="overflow-y-auto" style={{ height }}>
        <div className="relative grid grid-cols-[36px_repeat(7,minmax(0,1fr))]" style={{ height: 48 * ROW }}>
          <div className="relative">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="absolute right-1 -translate-y-1/2 text-[10px] text-sub" style={{ top: h * 2 * ROW }}>
                {h ? hhmm(h * 60).slice(0, 2) : ""}
              </span>
            ))}
          </div>
          {days.map((d) => {
            const off = cal.day_offs.includes(d);
            return (
              <div key={d} className={`relative border-l border-line ${d === t ? "bg-lime/25" : ""} ${off ? "bg-fill" : ""}`}>
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} className="absolute inset-x-0 border-t border-line" style={{ top: h * 2 * ROW }} />
                ))}
                {off && <span className="absolute inset-x-0 top-[50%] text-center text-[10px] font-bold text-gray-text">종일</span>}
                {!off &&
                  segmentsOn(cal.events, d).map((s) => (
                    <div
                      key={`${s.event.id}-${s.occurrence}-${s.start}`}
                      className="absolute inset-x-0.5 overflow-hidden rounded-xs bg-fill px-0.5 text-[10px] font-bold leading-tight text-gray-text shadow-[inset_2px_0_0_var(--color-gray-strong)]"
                      style={{ top: (s.start / 30) * ROW + 1, height: ((s.end - s.start) / 30) * ROW - 2 }}
                      title={s.event.title ?? "일정 있음"}
                    >
                      {s.event.title}
                    </div>
                  ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function WeekNav({ start, onChange }: { start: DateStr; onChange: (s: DateStr) => void }) {
  const s = parseDate(start);
  const e = parseDate(addDays(start, 6));
  return (
    <div className="flex items-center gap-1">
      <h2 className="text-body font-bold">
        {s.getMonth() + 1}월 {s.getDate()}일 ~ {s.getMonth() === e.getMonth() ? "" : `${e.getMonth() + 1}월 `}
        {e.getDate()}일
      </h2>
      <div className="ml-auto flex">
        <button type="button" aria-label="이전 주" onClick={() => onChange(addDays(start, -7))} className="flex size-9 items-center justify-center">
          <Icon name="back" size={20} />
        </button>
        <button type="button" aria-label="다음 주" onClick={() => onChange(addDays(start, 7))} className="flex size-9 items-center justify-center">
          <Icon name="forward" size={20} />
        </button>
      </div>
    </div>
  );
}

/** F-01 친구 시간표 본문: [주][월] 전환. 읽기 전용 */
export default function FriendCalendar({ friend, compact }: { friend: Profile; compact?: boolean }) {
  const { cal, failed, reload } = useFriendCalendar(friend.id);
  const t = today();
  const [view, setView] = useState<"week" | "month">("week");
  const [week, setWeek] = useState(weekStart(t));
  const [month, setMonth] = useState(monthStart(t));
  const [selected, setSelected] = useState<DateStr>(t);

  const head = (
    <div className="flex items-center gap-3 pb-3">
      {compact && <Avatar profile={friend} size={36} />}
      <div className="min-w-0 flex-1">
        {compact && <p className="truncate text-subtitle font-bold">{fullName(friend)}</p>}
        <p className="flex items-center gap-1.5 text-caption">
          <span className="rounded-full bg-fill px-2 py-0.5 font-bold text-gray-text">읽기 전용</span>
          {cal && <span className="text-sub">{VIS_LABEL[cal.visibility]}</span>}
        </p>
      </div>
      {cal && cal.visibility !== "private" && (
        <div role="radiogroup" aria-label="보기" className="flex h-8 rounded-full bg-fill p-0.5">
          {(["week", "month"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              onClick={() => setView(v)}
              className={`w-9 rounded-full text-caption font-bold ${view === v ? "bg-surface text-ink shadow-[0_1px_2px_rgba(31,42,68,0.15)]" : "text-sub"}`}
            >
              {v === "week" ? "주" : "월"}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (failed)
    return (
      <>
        {head}
        <EmptyState title="시간표를 불러오지 못했어요" action={<Button variant="soft" onClick={reload}>다시 시도</Button>} />
      </>
    );
  if (!cal)
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        {head}
        <Skeleton className="h-[420px] w-full rounded-card" />
      </div>
    );
  if (cal.visibility === "private")
    return (
      <>
        {head}
        <PrivateNotice />
      </>
    );

  if (view === "week" || compact) {
    return (
      <div>
        {head}
        <WeekNav start={week} onChange={setWeek} />
        <div className="pt-2">
          <FriendWeek cal={cal} start={week} height={compact ? 460 : 540} />
        </div>
      </div>
    );
  }

  const segs = segmentsOn(cal.events, selected);
  const off = cal.day_offs.includes(selected);
  return (
    <div>
      {head}
      <CalendarLayout
        coverTab={false}
        bottom={0}
        calendar={
          <MonthCalendar
            month={month}
            onMonthChange={setMonth}
            selected={selected}
            onSelect={(d) => {
              setSelected(d);
              if (d.slice(0, 7) !== month.slice(0, 7)) setMonth(monthStart(d));
            }}
            onToday={() => {
              setMonth(monthStart(t));
              setSelected(t);
            }}
            look={(d) => {
              const o = cal.day_offs.includes(d);
              const n = segmentsOn(cal.events, d).length;
              return { className: o ? "bg-fill text-gray-text" : d === t ? "bg-lime" : undefined, marks: <Dots gray={o ? 0 : n} /> };
            }}
          />
        }
        header={
          <div>
            <DatePickTitle
              value={selected}
              onChange={(d) => {
                setSelected(d);
                setMonth(monthStart(d));
              }}
            />
            <p className="text-caption font-normal text-sub">{off ? "하루 종일 불가능" : segs.length ? `일정 ${segs.length}개` : "일정 없음"}</p>
          </div>
        }
      >
        <Timetable
          readOnly
          resetKey={selected}
          dayOff={off}
          blocks={off ? [] : segs.map((s) => ({ key: `${s.event.id}-${s.start}`, start: s.start, end: s.end, tone: "friend", title: s.event.title ?? "일정 있음" }))}
          nextDay={{ label: `다음날 ${shortDate(addDays(selected, 1))}`, blocks: segmentsOn(cal.events, addDays(selected, 1)).map((s) => ({ key: `n-${s.event.id}-${s.start}`, start: s.start, end: s.end, tone: "friend", title: s.event.title ?? "" })) }}
        />
      </CalendarLayout>
    </div>
  );
}
