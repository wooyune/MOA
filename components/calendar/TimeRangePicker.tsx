"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DAY, durationLabel, hhmm } from "@/lib/time";

type Quick = { label: string; start?: number; end?: number; duration?: number };

type Props = {
  start: number;
  end: number;
  onChange: (start: number, end: number) => void;
  /** 빠른 선택: 길이(시작은 그대로) 또는 시작~끝 */
  quick?: Quick[];
  /**
   * 모임방처럼 플레이 시간이 정해져 있을 때만: 시작을 바꾸면 끝을 이만큼 뒤로.
   * 없으면 끝은 사용자가 직접 바꿀 때까지 그대로 둡니다.
   */
  followDuration?: number;
  /** 두 칸 이름 (기본 "시작" / "끝") */
  labels?: [string, string];
  /** 아래 "N시간" 줄을 숨김 (루틴처럼 길이가 의미 없을 때) */
  hideDuration?: boolean;
};

/** 끝 시각(0~1440)을 시작 기준으로: 시작보다 이르거나 같으면 다음 날 */
const endAfter = (clock: number, start: number) => (clock <= start ? clock + DAY : clock);

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
const MINUTES = ["00", "30"];
const DAYS = ["당일", "다음 날"];
const ROW = 40; // 휠 한 줄 높이(px)

/**
 * 휠 한 칸: 위아래로 굴려 가운데 줄에 멈춘 값을 고릅니다. 줄을 눌러도 그 값으로 가요.
 * 키보드는 ↑↓.
 */
function Wheel({ items, index, onPick, label, className = "" }: { items: string[]; index: number; onPick: (i: number) => void; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moving = useRef(false);

  // 처음 열 때는 바로 그 자리로
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = index * ROW;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 바깥에서 값이 바뀌면(빠른 선택, 다음 날 자동 등) 따라 굴러감
  useEffect(() => {
    const el = ref.current;
    if (!el || moving.current) return;
    if (Math.round(el.scrollTop / ROW) !== index) el.scrollTo({ top: index * ROW, behavior: "smooth" });
  }, [index]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const settle = () => {
    const el = ref.current;
    if (!el) return;
    moving.current = false;
    const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ROW)));
    if (i !== index) onPick(i);
    else if (Math.abs(el.scrollTop - i * ROW) > 1) el.scrollTo({ top: i * ROW, behavior: "smooth" });
  };

  return (
    <div className={`relative h-[200px] min-w-0 flex-1 ${className}`}>
      <div
        ref={ref}
        role="listbox"
        aria-label={label}
        tabIndex={0}
        onScroll={() => {
          moving.current = true;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(settle, 110);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const i = Math.max(0, Math.min(items.length - 1, index + (e.key === "ArrowDown" ? 1 : -1)));
            if (i !== index) onPick(i);
          }
        }}
        className="relative z-[1] h-full snap-y snap-mandatory overflow-y-auto overscroll-contain py-[80px] outline-none [scrollbar-width:none] focus-visible:shadow-[inset_0_0_0_2px_var(--color-navy)] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((t, i) => (
          <button
            key={t}
            type="button"
            role="option"
            aria-selected={i === index}
            tabIndex={-1}
            onClick={() => ref.current?.scrollTo({ top: i * ROW, behavior: "smooth" })}
            className={`flex h-10 w-full snap-center items-center justify-center text-subtitle transition-colors ${i === index ? "font-bold text-ink" : "font-medium text-faint"}`}
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

/** 시간 칸 하나 (누르면 아래에 휠이 열림) */
function TimeBox({ label, value, nextDay, active, onClick }: { label: string; value: number; nextDay?: boolean; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={active}
      onClick={onClick}
      className={`flex h-14 min-w-0 flex-1 flex-col justify-center rounded-lg bg-surface px-3.5 text-left ${
        active ? "shadow-[inset_0_0_0_2px_var(--color-navy)]" : "shadow-[inset_0_0_0_1.5px_var(--color-border)]"
      }`}
    >
      <span className="flex items-center gap-1.5 text-caption text-sub">
        {label}
        {nextDay && <span className="rounded-xs bg-lime px-1.5 text-[11px] font-bold text-navy">다음 날</span>}
      </span>
      <span className="text-subtitle font-bold text-ink">{hhmm(value % DAY)}</span>
    </button>
  );
}

/**
 * C-01 시간 고르기: [시작] ~ [끝] 칸을 누르면 아래에 휠(시 · 분, 끝은 당일/다음 날까지)이 열려요. 30분 단위.
 * 끝을 시작보다 이르게 고르면 저절로 "다음 날"로 넘어가고, 끝은 시작부터 24시간까지 고를 수 있어요.
 */
export default function TimeRangePicker({ start, end, onChange, quick, followDuration, labels = ["시작", "끝"], hideDuration }: Props) {
  const [open, setOpen] = useState<"start" | "end" | null>(null);
  const len = end - start;
  const pickStart = (s: number) => onChange(s, followDuration ? s + followDuration : Math.min(endAfter(end % DAY, s), s + DAY));
  const pickEnd = (e: number, dayWheel = false) => {
    // 날 휠로 "당일"을 골랐는데 시각이 시작보다 이르면: 당일 안에서 시작 30분 뒤로 (자정 넘으면 다음 날)
    if (dayWheel && e < DAY && e <= start) e = Math.min(start + 30, DAY);
    let v = e <= start ? e + DAY : e; // 시 휠로 시작보다 이른 시각을 고르면 다음 날
    if (v - start > DAY) v = start + DAY; // 최대 24시간
    onChange(start, v);
  };

  const sh = Math.floor(start / 60) % 24;
  const sm = start % 60 >= 30 ? 1 : 0;
  const ed = end >= DAY ? 1 : 0;
  const eh = Math.floor((end % DAY) / 60);
  const em = end % 60 >= 30 ? 1 : 0;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <TimeBox label={labels[0]} value={start} active={open === "start"} onClick={() => setOpen(open === "start" ? null : "start")} />
        <span className="text-sub">~</span>
        <TimeBox label={labels[1]} value={end} nextDay={end >= DAY} active={open === "end"} onClick={() => setOpen(open === "end" ? null : "end")} />
      </div>

      {open && (
        <div className="relative flex gap-1 rounded-xl bg-surface px-2 shadow-[inset_0_0_0_1px_var(--color-line)]">
          {/* 가운데 고른 줄 */}
          <span aria-hidden className="pointer-events-none absolute inset-x-2 top-[80px] h-10 rounded-lg bg-fill" />
          {open === "start" ? (
            <>
              <Wheel key="sh" label={`${labels[0]} 시`} items={HOURS.map((h) => `${h}시`)} index={sh} onPick={(i) => pickStart(i * 60 + sm * 30)} />
              <Wheel key="sm" label={`${labels[0]} 분`} items={MINUTES.map((m) => `${m}분`)} index={sm} onPick={(i) => pickStart(sh * 60 + i * 30)} />
            </>
          ) : (
            <>
              <Wheel key="ed" label={`${labels[1]} 날`} items={DAYS} index={ed} onPick={(i) => pickEnd(i * DAY + eh * 60 + em * 30, true)} className="flex-[1.2]" />
              <Wheel key="eh" label={`${labels[1]} 시`} items={HOURS.map((h) => `${h}시`)} index={eh} onPick={(i) => pickEnd(ed * DAY + i * 60 + em * 30)} />
              <Wheel key="em" label={`${labels[1]} 분`} items={MINUTES.map((m) => `${m}분`)} index={em} onPick={(i) => pickEnd(ed * DAY + eh * 60 + i * 30)} />
            </>
          )}
        </div>
      )}

      <p className="text-caption font-normal text-sub">
        {[
          hideDuration ? "" : durationLabel(len),
          end > DAY ? `다음 날 ${hhmm(end - DAY)}까지 이어져요` : end === DAY ? "자정까지" : "",
          open ? "" : "칸을 누르면 휠로 고를 수 있어요",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {quick && quick.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {quick.map((q) => {
            const qs = q.start ?? start;
            const qe = q.end ?? (q.duration ? start + q.duration : end);
            const on = qs === start && qe === end;
            return (
              <button
                key={q.label}
                type="button"
                onClick={() => onChange(qs, qe)}
                className={`h-9 rounded-full px-3.5 text-[13px] font-semibold ${on ? "bg-navy text-white" : "bg-fill text-ink"}`}
              >
                {q.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
