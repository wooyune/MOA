"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import MiniCalendar from "@/components/calendar/MiniCalendar";
import Wheel, { WheelPanel } from "@/components/calendar/Wheel";
import { playDateLabel } from "@/lib/records/search";
import type { DatePrecision } from "@/lib/records/types";
import { today, type DateStr } from "@/lib/time";

export type PreciseDate = { date: DateStr | null; date_precision: DatePrecision };

const LEVELS: { key: DatePrecision; label: string }[] = [
  { key: "day", label: "일자" },
  { key: "month", label: "연월" },
  { key: "year", label: "연도" },
  { key: "unknown", label: "모름" },
];

/**
 * 날짜 칸 (L-05): 정밀도(일자 · 연월 · 연도 · 모름)를 고르고 그 수준만 저장. 빈 부분을 채우지 않음
 * month면 그 달 1일, year면 1월 1일로 저장
 */
export default function DatePrecisionPicker({ value, onChange, label = "날짜" }: { value: PreciseDate; onChange: (v: PreciseDate) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold">{label}</span>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-[52px] items-center justify-between rounded-lg bg-surface px-4 text-left text-base shadow-[inset_0_0_0_1.5px_var(--color-border)]"
      >
        <span className={value.date ? "text-ink" : "text-sub"}>{playDateLabel(value)}</span>
        <Icon name="down" size={18} className="text-sub" />
      </button>
      {open && (
        <PickerSheet
          value={value}
          onClose={() => setOpen(false)}
          onPick={(v) => {
            onChange(v);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function PickerSheet({ value, onPick, onClose }: { value: PreciseDate; onPick: (v: PreciseDate) => void; onClose: () => void }) {
  const t = today();
  const [level, setLevel] = useState<DatePrecision>(value.date_precision);
  const [day, setDay] = useState<DateStr>(value.date ?? t);
  const thisYear = Number(t.slice(0, 4));
  const years = Array.from({ length: 30 }, (_, i) => thisYear - 29 + i);
  const [y, setY] = useState(Number((value.date ?? t).slice(0, 4)));
  const [m, setM] = useState(Number((value.date ?? t).slice(5, 7)));
  const result = (): PreciseDate => {
    if (level === "unknown") return { date: null, date_precision: "unknown" };
    if (level === "year") return { date: `${y}-01-01`, date_precision: "year" };
    if (level === "month") return { date: `${y}-${String(m).padStart(2, "0")}-01`, date_precision: "month" };
    return { date: day, date_precision: "day" };
  };
  const future = (() => {
    const r = result();
    return !!r.date && r.date.slice(0, r.date_precision === "year" ? 4 : r.date_precision === "month" ? 7 : 10) > t.slice(0, r.date_precision === "year" ? 4 : r.date_precision === "month" ? 7 : 10);
  })();
  return (
    <Sheet
      open
      z="z-[60]"
      onClose={onClose}
      title="언제 했나요?"
      footer={
        <Button block disabled={future} onClick={() => onPick(result())}>
          {future ? "지난 날짜만 넣을 수 있어요" : "고르기"}
        </Button>
      }
    >
      <div role="radiogroup" aria-label="날짜 정밀도" className="flex gap-1 rounded-full bg-fill p-1">
        {LEVELS.map((l) => (
          <button
            key={l.key}
            type="button"
            role="radio"
            aria-checked={level === l.key}
            onClick={() => setLevel(l.key)}
            className={`h-9 flex-1 rounded-full text-[13px] ${level === l.key ? "bg-navy font-bold text-white" : "font-semibold text-sub"}`}
          >
            {l.label}
          </button>
        ))}
      </div>
      <div className="pt-3">
        {level === "day" && <MiniCalendar value={day} onChange={setDay} max={t} />}
        {level === "month" && (
          <WheelPanel>
            <Wheel label="년" items={years.map((v) => `${v}년`)} index={Math.max(0, years.indexOf(y))} onPick={(i) => setY(years[i])} />
            <Wheel label="월" items={Array.from({ length: 12 }, (_, i) => `${i + 1}월`)} index={m - 1} onPick={(i) => setM(i + 1)} />
          </WheelPanel>
        )}
        {level === "year" && (
          <WheelPanel>
            <Wheel label="년" items={years.map((v) => `${v}년`)} index={Math.max(0, years.indexOf(y))} onPick={(i) => setY(years[i])} />
          </WheelPanel>
        )}
        {level === "unknown" && <p className="py-6 text-center text-body text-sub">날짜 없이 기록해요. 목록에서는 맨 뒤에 놓여요.</p>}
      </div>
    </Sheet>
  );
}
