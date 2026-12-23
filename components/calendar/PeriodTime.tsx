"use client";

import { useState } from "react";
import { elapsedLabel, periodDraft } from "@/lib/schedule";
import { dateLabel, DAY, hhmm } from "@/lib/time";
import { dayName, type Period } from "./DateField";
import Wheel, { WheelPanel } from "./Wheel";

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}시`);
const MINUTES = ["00분", "30분"];

/** H-02 기간 일정의 시작·종료 (날짜 + 시각). start는 시작일, end는 종료일 0시부터의 분 */
export default function PeriodTime({ period, start, end, onChange, onDate }: { period: Period; start: number; end: number; onChange: (start: number, end: number) => void; onDate: (side: "start" | "end") => void }) {
  const [open, setOpen] = useState<"start" | "end" | null>(null);
  const draft = periodDraft(period.from, period.to, { start, end });
  const row = (side: "start" | "end", name: string, min: number) => {
    const set = (v: number) => (side === "start" ? onChange(v, end) : onChange(start, v));
    const m = min % DAY;
    const bad = side === "end" && !draft;
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="w-8 shrink-0 text-[13px] font-semibold text-sub">{name}</span>
          <button type="button" aria-label={`${name} 날짜 ${dateLabel(side === "start" ? period.from : period.to)}`} onClick={() => onDate(side)} className="h-12 min-w-0 flex-1 truncate rounded-lg bg-surface px-3 text-left text-sm font-semibold shadow-[inset_0_0_0_1.5px_var(--color-border)]">
            {dateLabel(side === "start" ? period.from : period.to)}
          </button>
          <button
            type="button"
            aria-label={`${name} 시각 ${min === DAY ? "24:00" : hhmm(min)}`}
            aria-expanded={open === side}
            onClick={() => setOpen(open === side ? null : side)}
            className={`h-12 w-[84px] shrink-0 rounded-lg bg-surface text-subtitle font-bold ${
              bad ? "shadow-[inset_0_0_0_2px_var(--color-danger-text)]" : open === side ? "shadow-[inset_0_0_0_2px_var(--color-navy)]" : "shadow-[inset_0_0_0_1.5px_var(--color-border)]"
            }`}
          >
            {min === DAY ? "24:00" : hhmm(min)}
          </button>
        </div>
        {open === side && (
          <WheelPanel>
            <Wheel label={`${name} 시`} items={HOURS} index={Math.floor(m / 60)} onPick={(i) => set(i * 60 + (m % 60))} />
            <Wheel label={`${name} 분`} items={MINUTES} index={m % 60 ? 1 : 0} onPick={(i) => set(m - (m % 60) + i * 30)} />
          </WheelPanel>
        )}
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-2">
      {row("start", "시작", start)}
      {row("end", "종료", end)}
      {draft ? (
        <p className="text-body font-bold">{elapsedLabel((draft.period_end_min ?? draft.end_min) - draft.start_min)}</p>
      ) : (
        <p role="alert" className="text-[13px] font-semibold text-danger-text">
          종료가 시작보다 늦어야 해요. 종료 날짜나 시간을 바꿔 주세요.
        </p>
      )}
      {draft && end === 0 && (
        <p className="text-caption font-normal leading-normal text-sub">
          {dayName(period.to)} 0시에 끝나요. {dayName(period.to)}은 비어 있어요.
        </p>
      )}
    </div>
  );
}
