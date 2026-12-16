"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import MiniCalendar from "@/components/calendar/MiniCalendar";
import TimeRangePicker from "@/components/calendar/TimeRangePicker";
import { DAY, dateLabel, endLabel, hhmm, type DateStr } from "@/lib/time";

/** "19", "22:30", "01" */
const short = (m: number) => (m % 60 ? hhmm(m) : hhmm(m).slice(0, 2));

export type AvailTarget = { mode: "new"; date: DateStr; start: number } | { mode: "edit"; date: DateStr; start: number; end: number };

type Props = {
  target: AvailTarget;
  playtime: number;
  min: DateStr;
  max: DateStr;
  onClose: () => void;
  /** 고른 날마다 [start, end) 를 넣음. edit이면 원래 칸을 먼저 비움 */
  onSave: (dates: DateStr[], start: number, end: number) => Promise<void>;
  onDelete?: () => Promise<void>;
};

/** R-03 "이 방에서만 비는 시간" 입력창. 시작을 고르면 끝은 플레이타임만큼 자동으로 */
export default function AvailEditor({ target, playtime, min, max, onClose, onSave, onDelete }: Props) {
  const [start, setStart] = useState(target.start);
  const [end, setEnd] = useState(target.mode === "edit" ? target.end : target.start + playtime);
  const [more, setMore] = useState<DateStr[]>([]);
  const [showMore, setShowMore] = useState(false);
  const [busy, setBusy] = useState(false);

  const quick = [
    ...[19, 20, 21, 22].map((h) => ({ label: `${short(h * 60)}~${short(h * 60 + playtime)}`, start: h * 60, end: h * 60 + playtime })),
    { label: "하루 종일", start: 0, end: DAY },
  ];

  const save = async () => {
    setBusy(true);
    try {
      await onSave([target.date, ...more.filter((d) => d !== target.date)], start, end);
      onClose();
    } catch {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={target.mode === "edit" ? "이 방에서만 비는 시간 바꾸기" : "이 방에서만 비는 시간 추가"}
      aside={<span className="text-caption font-semibold text-sub">{dateLabel(target.date)}</span>}
      footer={
        <div className="flex gap-2">
          {target.mode === "edit" && onDelete ? (
            <Button
              variant="ghost"
              aria-label="이 시간 지우기"
              onClick={async () => {
                setBusy(true);
                await onDelete().catch(() => {});
                onClose();
              }}
            >
              <Icon name="trash" size={18} className="text-danger-text" />
            </Button>
          ) : (
            <Button variant="ghost" onClick={onClose}>
              취소
            </Button>
          )}
          <Button block loading={busy} disabled={end <= start} onClick={save}>
            {target.mode === "edit" ? "저장" : more.length ? `${more.filter((d) => d !== target.date).length + 1}일에 추가하기` : "추가하기"}
          </Button>
        </div>
      }
    >
      <TimeRangePicker
        start={start}
        end={end}
        followDuration={playtime}
        quick={quick}
        onChange={(s, e) => {
          setStart(s);
          setEnd(e);
        }}
      />
      <p className="pt-2 text-caption font-normal text-sub">
        {hhmm(start)} ~ {endLabel(end)} · 내 일정과 겹치는 시간은 빼고 넣어요.
      </p>
      {target.mode === "new" && (
        <div className="pt-4">
          <button type="button" aria-expanded={showMore} onClick={() => setShowMore((v) => !v)} className="flex h-11 w-full items-center justify-between rounded-lg bg-fill px-4 text-sm font-bold">
            같은 시간 넣을 날 더 고르기 {more.length > 0 && <span className="text-navy">{more.length}일</span>}
            <Icon name="down" size={16} className={showMore ? "rotate-180" : ""} />
          </button>
          {showMore && (
            <div className="pt-3">
              <MiniCalendar
                values={[target.date, ...more]}
                onToggle={(d) => d !== target.date && setMore((m) => (m.includes(d) ? m.filter((x) => x !== d) : [...m, d]))}
                min={min}
                max={max}
                initialMonth={target.date}
              />
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
