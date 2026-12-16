"use client";

import { useState } from "react";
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

/**
 * "HH:MM" 글자 → 분. 숫자만 써도 됨: "9" → 09:00, "930" → 09:30, "2330" → 23:30.
 * 30분 단위로 맞춥니다(시작은 내림, 끝은 올림). 틀리면 null.
 */
function parseTime(text: string, round: "floor" | "ceil"): number | null {
  const d = text.replace(/\D/g, "");
  if (!d) return null;
  let h: number;
  let m: number;
  if (d.length <= 2) {
    h = Number(d);
    m = 0;
  } else {
    h = Number(d.slice(0, d.length - 2));
    m = Number(d.slice(-2));
  }
  if (h > 24 || m > 59 || (h === 24 && m > 0)) return null;
  const total = h * 60 + m;
  return (round === "floor" ? Math.floor(total / 30) : Math.ceil(total / 30)) * 30;
}

/** 입력 중에는 쓴 그대로(숫자와 ":")만 둡니다. 모양을 바꾸면 커서가 튀어서 */
function typing(v: string) {
  return v.replace(/[^\d:]/g, "").slice(0, 5);
}

/** 시간 칸 하나. 누르면 칸이 비고(지금 값은 흐리게) 바로 숫자를 씀. 칸을 벗어나거나 4자리를 채우면 반영, 비워 두면 그대로 */
function TimeBox({
  label,
  value,
  nextDay,
  round,
  onCommit,
}: {
  label: string;
  value: number;
  nextDay?: boolean;
  round: "floor" | "ceil";
  onCommit: (clock: number) => void;
}) {
  const [text, setText] = useState<string | null>(null); // null = 쓰는 중 아님
  const [bad, setBad] = useState(false);
  const commit = (t: string) => {
    const v = parseTime(t, round);
    if (v === null) {
      setBad(true);
      return false;
    }
    setBad(false);
    setText(null);
    onCommit(v === DAY && round === "floor" ? 0 : v);
    return true;
  };
  return (
    <label
      className={`flex h-14 min-w-0 flex-1 flex-col justify-center rounded-lg bg-surface px-3.5 ${
        bad
          ? "shadow-[inset_0_0_0_2px_var(--color-danger)]"
          : "shadow-[inset_0_0_0_1.5px_var(--color-border)] focus-within:shadow-[inset_0_0_0_2px_var(--color-navy)]"
      }`}
    >
      <span className="flex items-center gap-1.5 text-caption text-sub">
        {label}
        {nextDay && text === null && <span className="rounded-xs bg-lime px-1.5 text-[11px] font-bold text-navy">다음 날</span>}
      </span>
      <input
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        placeholder={hhmm(value % DAY)}
        value={text ?? hhmm(value % DAY)}
        onFocus={() => setText("")}
        onChange={(e) => {
          const t = typing(e.target.value);
          setText(t);
          setBad(false);
          if (t.replace(/\D/g, "").length === 4 && commit(t)) e.target.blur();
        }}
        onBlur={(e) => {
          // 상태(text)는 아직 옛 값일 수 있어 칸에 실제로 있는 글자를 씁니다
          const t = e.currentTarget.value;
          if (text === null) return;
          if (t === "") {
            setText(null);
            return;
          }
          if (!commit(t)) {
            setText(null);
            setTimeout(() => setBad(false), 1500);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className="w-full bg-transparent text-subtitle font-bold text-ink outline-none placeholder:text-faint"
      />
    </label>
  );
}

/**
 * C-01 시간 고르기: [시작] ~ [끝] 두 칸에 시간을 직접 씁니다 (24시간, 30분 단위).
 * 끝이 시작보다 이르면 다음 날로 보고 "다음 날" 표시. 예: 23:00 ~ 02:00 → 다음 날 02:00까지.
 */
export default function TimeRangePicker({ start, end, onChange, quick, followDuration, labels = ["시작", "끝"], hideDuration }: Props) {
  const len = end - start;
  const pickStart = (s: number) => onChange(s, followDuration ? s + followDuration : endAfter(end % DAY, s));
  const pickEnd = (clock: number) => onChange(start, endAfter(clock, start));

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <TimeBox label={labels[0]} value={start} round="floor" onCommit={pickStart} />
        <span className="text-sub">~</span>
        <TimeBox label={labels[1]} value={end} nextDay={end > DAY} round="ceil" onCommit={pickEnd} />
      </div>
      <p className="text-caption font-normal text-sub">
        {hideDuration ? "" : durationLabel(len)}
        {end > DAY ? `${hideDuration ? "" : " · "}다음 날 ${hhmm(end - DAY)}까지 이어져요` : ""}
        {!hideDuration || end > DAY ? " · " : ""}24시간 기준, 숫자만 써도 돼요 (2330 → 23:30)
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
