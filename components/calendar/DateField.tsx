"use client";

import { useEffect, useRef, useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Segmented from "@/components/common/Segmented";
import { dateLabel, diffDays, type DateStr } from "@/lib/time";
import MiniCalendar from "./MiniCalendar";

export type Period = { from: DateStr; to: DateStr };
type Side = "start" | "end";

/** 한 줄 날짜 (해가 다르면 연도까지) */
const label = (d: DateStr) => `${d.slice(0, 4) === new Date().getFullYear().toString() ? "" : `${d.slice(0, 4)}년 `}${dateLabel(d)}`;
const plain = (d: DateStr) => dateLabel(d).replace(/ \(.\)$/, "");

/**
 * H-02 날짜 칸: 누르면 달력이 열리고 [하루 | 기간]을 고름.
 * 하루는 지금처럼 한 번 누르면 끝. 기간은 시작일·종료일을 누른 뒤 [선택한 기간 적용].
 */
export default function DateField({
  date,
  period,
  open,
  side = null,
  badge,
  blocked,
  onOpen,
  onDay,
  onPeriod,
}: {
  date: DateStr;
  period: Period | null;
  open: boolean;
  /** 기간에서 이쪽 날짜만 다시 고르려고 연 것 */
  side?: Side | null;
  /** 날짜 오른쪽 배지 ("4일") */
  badge?: string;
  /** 반복 일정이라 기간을 고를 수 없음 */
  blocked: boolean;
  onOpen: (open: boolean) => void;
  onDay: (d: DateStr) => void;
  onPeriod: (p: Period) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold">날짜</span>
      <button
        type="button"
        onClick={() => onOpen(!open)}
        aria-expanded={open}
        className="flex min-h-[52px] items-center gap-2 rounded-lg bg-surface px-4 py-2 text-left text-base shadow-[inset_0_0_0_1.5px_var(--color-border)]"
      >
        <span className="min-w-0 flex-1">{period ? `${label(period.from).replace(/ \(.\)$/, "")} ~ ${period.from.slice(0, 4) === period.to.slice(0, 4) ? plain(period.to) : label(period.to).replace(/ \(.\)$/, "")}` : dateLabel(date)}</span>
        {badge && <span className="shrink-0 rounded-xs bg-sky-light px-2 py-0.5 text-caption font-bold">{badge}</span>}
        <Icon name="down" size={18} className="shrink-0 text-sub" />
      </button>
      {open && <Panel key={side ?? "all"} date={date} period={period} side={side} blocked={blocked} onClose={() => onOpen(false)} onDay={onDay} onPeriod={onPeriod} />}
    </div>
  );
}

function Panel({ date, period, side, blocked, onClose, onDay, onPeriod }: { date: DateStr; period: Period | null; side: Side | null; blocked: boolean; onClose: () => void; onDay: (d: DateStr) => void; onPeriod: (p: Period) => void }) {
  const [mode, setMode] = useState<"day" | "period">(period ? "period" : "day");
  const [a, setA] = useState<DateStr | null>(period?.from ?? null);
  const [b, setB] = useState<DateStr | null>(period?.to ?? null);
  /** 다음에 누르는 날이 들어갈 칸 */
  const [next, setNext] = useState<Side>(side ?? "start");
  /** 시작일만 다시 고르는 중: 종료일은 남겨 둠 */
  const [keepEnd, setKeepEnd] = useState(side === "start");

  const tap = (d: DateStr) => {
    if (mode === "day") return onDay(d);
    if (next === "end" && a && d >= a) {
      setB(d);
      setNext("start");
      setKeepEnd(false);
      return;
    }
    if (keepEnd && b && d <= b) {
      setA(d);
      setKeepEnd(false);
      return;
    }
    // 새로 고르기. 시작일보다 이른 날을 누르면 그날이 새 시작일
    setA(d);
    setB(null);
    setNext("end");
    setKeepEnd(false);
  };
  // 두 날을 다 고르면 [선택한 기간 적용]이 보이게 (작은 폰은 달력 아래로 밀려 있음)
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mode === "period" && b) foot.current?.scrollIntoView({ block: "nearest" });
  }, [mode, b]);
  const days = a && b ? diffDays(a, b) + 1 : 0;
  const guide = !a ? "시작일을 눌러 주세요" : !b ? "이제 종료일을 눌러 주세요" : keepEnd ? "새 시작일을 눌러 주세요" : next === "end" ? "새 종료일을 눌러 주세요" : days === 1 ? "하루 일정이에요" : `총 ${days}일`;
  const box = (k: Side, name: string, v: DateStr | null) => {
    const on = k === "end" ? next === "end" : keepEnd || (next === "start" && !days);
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={() => {
          if (k === "end") {
            if (!a) return;
            setNext("end");
            setKeepEnd(false);
          } else {
            setNext("start");
            if (b) setKeepEnd(true);
            else setA(null);
          }
        }}
        className={`flex h-14 min-w-0 flex-1 flex-col justify-center rounded-lg bg-surface px-3 text-left ${on ? "shadow-[inset_0_0_0_2px_var(--color-navy)]" : "shadow-[inset_0_0_0_1.5px_var(--color-border)]"}`}
      >
        <span className="text-caption text-sub">{name}</span>
        <span className={`truncate text-sm font-bold ${v ? "" : "text-sub"}`}>{v ? dateLabel(v) : "눌러 주세요"}</span>
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-cream p-3">
      <Segmented
        label="날짜 고르는 방법"
        value={mode}
        options={[
          { v: "day", label: "하루" },
          { v: "period", label: "기간", disabled: blocked },
        ]}
        onChange={(m) => {
          setMode(m);
          if (m === "period" && !period) {
            setA(null);
            setB(null);
            setNext("start");
          }
        }}
      />
      {blocked && <p className="text-caption font-normal leading-normal text-sub">반복 일정은 하루씩만 고를 수 있어요. 기간으로 바꾸려면 반복을 [안 함]으로 바꿔 주세요.</p>}
      {mode === "period" && (
        <div className="flex items-center gap-1.5">
          {box("start", "시작일", a)}
          <span className="text-sub">~</span>
          {box("end", "종료일", b)}
        </div>
      )}
      <MiniCalendar
        key={mode}
        value={mode === "day" ? (period ? null : date) : undefined}
        range={mode === "period" ? { start: a, end: b } : undefined}
        initialMonth={mode === "period" && side === "end" ? (period?.to ?? date) : (period?.from ?? date)}
        onChange={tap}
      />
      {mode === "period" && (
        <>
          <div className="flex min-h-11 items-center justify-between gap-2">
            <p aria-live="polite" className="text-sm font-bold">
              {guide}
            </p>
            {a && (
              <button
                type="button"
                onClick={() => {
                  setA(null);
                  setB(null);
                  setNext("start");
                  setKeepEnd(false);
                }}
                className="h-11 px-2 text-[13px] font-semibold text-sub"
              >
                초기화
              </button>
            )}
          </div>
          <div ref={foot} className="flex scroll-mb-3 gap-2">
            <Button variant="ghost" className="shrink-0" onClick={onClose}>
              취소
            </Button>
            <Button block className="!px-2" disabled={!days} onClick={() => a && b && (days === 1 ? onDay(a) : onPeriod({ from: a, to: b }))}>
              선택한 기간 적용
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export { plain as dayName };
