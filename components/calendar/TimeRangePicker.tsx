"use client";

import { useEffect, useRef, useState } from "react";
import { DAY, durationLabel, endLabel, hhmm, TIMES } from "@/lib/time";

type Quick = { label: string; start?: number; end?: number; duration?: number };

type Props = {
  start: number;
  end: number;
  onChange: (start: number, end: number) => void;
  /** 빠른 선택: 길이(시작은 그대로) 또는 시작~끝 */
  quick?: Quick[];
  /** 시작을 바꿀 때 끝을 이만큼 뒤로 (모임방은 플레이타임). 없으면 지금 길이를 그대로 */
  followDuration?: number;
  /** 시작을 바꿔도 끝 시각을 그대로 둠 (루틴: 사용자가 끝을 직접 바꿀 때까지) */
  keepEnd?: boolean;
  /** 두 칸 이름 (기본 "시작" / "끝") */
  labels?: [string, string];
};

/**
 * C-01 "가능한 시간 추가" 와 H-02 시간 선택: [시작] [끝] 두 칸, 누른 칸 아래에 30분 단위 시간 줄.
 * 끝이 시작보다 이르면 다음날로 이어지는 시간으로 처리하고 "다음날 01:00"처럼 표시.
 */
export default function TimeRangePicker({ start, end, onChange, quick, followDuration, keepEnd, labels = ["시작", "끝"] }: Props) {
  const [active, setActive] = useState<"start" | "end" | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const len = end - start;

  useEffect(() => {
    rowRef.current?.querySelector<HTMLElement>("[data-on=true]")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [active]);

  const pickStart = (s: number) => {
    if (keepEnd) {
      // 끝 시각(시:분)은 그대로, 새 시작보다 이르거나 같으면 다음날로
      const clock = end % DAY;
      onChange(s, clock <= s ? clock + DAY : clock);
      return;
    }
    onChange(s, s + (followDuration ?? len));
  };
  const pickEnd = (e: number) => {
    // e는 0~1410. 시작보다 이르거나 같으면 다음날
    const abs = e <= start ? e + DAY : e;
    onChange(start, abs);
  };

  const box = (which: "start" | "end") => {
    const on = active === which;
    const v = which === "start" ? hhmm(start) : endLabel(end);
    return (
      <button
        type="button"
        onClick={() => setActive(on ? null : which)}
        aria-expanded={on}
        className={`flex h-14 flex-1 flex-col items-start justify-center rounded-lg bg-surface px-3.5 text-left ${
          on ? "shadow-[inset_0_0_0_2px_var(--color-navy)]" : "shadow-[inset_0_0_0_1.5px_var(--color-border)]"
        }`}
      >
        <span className="text-caption text-sub">{which === "start" ? labels[0] : labels[1]}</span>
        <span className="text-subtitle font-bold">{v}</span>
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        {box("start")}
        <span className="text-sub">~</span>
        {box("end")}
      </div>
      {active && (
        <div ref={rowRef} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="listbox" aria-label={active === "start" ? "시작 시각" : "끝 시각"}>
          {TIMES.map((t) => {
            const cur = active === "start" ? start : end % DAY;
            const on = t === cur;
            const next = active === "end" && t <= start;
            return (
              <button
                key={t}
                type="button"
                role="option"
                aria-selected={on}
                data-on={on}
                onClick={() => (active === "start" ? pickStart(t) : pickEnd(t))}
                className={`flex h-11 min-w-[64px] shrink-0 flex-col items-center justify-center rounded-md text-sm font-semibold ${on ? "bg-navy text-white" : "bg-fill text-ink"}`}
              >
                {hhmm(t)}
                {next && <span className={`text-[10px] font-medium ${on ? "text-white/80" : "text-sub"}`}>다음날</span>}
              </button>
            );
          })}
        </div>
      )}
      <p className="text-caption font-normal text-sub">
        {durationLabel(len)}
        {end > DAY ? " · 다음날까지 이어져요" : ""}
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
