"use client";

import { MODE_NAME, type Mode } from "@/lib/avail";
import { PREF_OPTIONS } from "@/lib/room";
import { durationLabel } from "@/lib/time";

const PLAY_CHIPS = [120, 240, 360, 480, 600];

/** 예상 플레이타임 (모임 만들기 · 만든 뒤 시간 설정) */
export function PlayField({ play, setPlay }: { play: number | null; setPlay: (v: number) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between">
        <span className="text-[13px] font-semibold">예상 플레이타임</span>
        <span className="text-caption text-sub">30분 단위</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2.5">
        {PLAY_CHIPS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={play === p}
            onClick={() => setPlay(p)}
            className={`relative after:absolute after:-inset-y-1 after:inset-x-0 h-9 rounded-full px-3.5 text-[13px] ${play === p ? "bg-navy font-bold text-white" : "bg-fill font-semibold"}`}
          >
            {p / 60}시간
          </button>
        ))}
        <div className="ml-auto flex h-9 items-center rounded-full bg-surface shadow-[inset_0_0_0_1.5px_var(--color-border)]">
          <button type="button" aria-label="30분 줄이기" disabled={!play || play <= 30} onClick={() => setPlay(Math.max(30, (play ?? 60) - 30))} className="relative after:absolute after:-inset-y-1 after:inset-x-0 flex size-9 items-center justify-center text-ink disabled:text-faint">
            −
          </button>
          <span className="min-w-[68px] text-center text-[13px] font-bold" aria-live="polite">
            {play ? durationLabel(play) : "-"}
          </span>
          <button type="button" aria-label="30분 늘리기" disabled={!!play && play >= 720} onClick={() => setPlay(Math.min(720, (play ?? 0) + 30))} className="relative after:absolute after:-inset-y-1 after:inset-x-0 flex size-9 items-center justify-center text-ink disabled:text-faint">
            +
          </button>
        </div>
      </div>
    </div>
  );
}

/** 선호 시작 시간대. pref는 PREF_OPTIONS의 key */
export function PrefField({ pref, setPref }: { pref: string; setPref: (key: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold">선호 시작 시간대</span>
      <div role="radiogroup" aria-label="선호 시작 시간대" className="grid grid-cols-2 gap-1.5 min-[360px]:grid-cols-4">
        {PREF_OPTIONS.map((o) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={pref === o.key}
            onClick={() => setPref(o.key)}
            className={`flex min-h-12 flex-col items-center justify-center rounded-lg px-1 ${pref === o.key ? "bg-navy text-white" : "bg-fill text-ink"}`}
          >
            <span className="text-[13px] font-bold">{o.label}</span>
            <span className={`text-[11px] ${pref === o.key ? "text-white/80" : "text-sub"}`}>{o.desc}</span>
          </button>
        ))}
      </div>
      <p className="text-caption font-normal text-sub">추천 후보는 이 시간대에 시작하는 것만 골라요.</p>
    </div>
  );
}

/** 진행 방식. 멤버는 그 방식으로 정해 둔 모임 가능일로 응답함 */
export function ModeField({ mode, setMode, hint, required = false, disabled = false }: { mode: Mode | null; setMode: (m: Mode) => void; hint?: string; required?: boolean; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold">진행 방식{required && " (필수)"}</span>
      <div role="radiogroup" aria-label="진행 방식" aria-required={required || undefined} className="grid grid-cols-2 gap-1.5">
        {(["online", "offline"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            disabled={disabled}
            onClick={() => setMode(m)}
            className={`h-11 rounded-lg text-sm font-bold ${mode === m ? "bg-navy text-white" : "bg-fill text-ink"} disabled:opacity-60`}
          >
            {MODE_NAME[m]}
          </button>
        ))}
      </div>
      {hint && <p className="text-caption font-normal text-sub">{hint}</p>}
    </div>
  );
}

/** 무엇을 맞출까요? 날짜만 / 날짜와 시간 (모임 만들기 · 모임 설정) */
export function BasisPick({ time, onPick, disabled }: { time: boolean; onPick: (time: boolean) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label="무엇을 맞출까요?" className="grid grid-cols-2 gap-2">
      {(
        [
          [false, "날짜만", "시간은 나중에"],
          [true, "날짜와 시간", "시작 시간까지 추천"],
        ] as const
      ).map(([v, label, sub]) => {
        const on = time === v;
        return (
          <button
            key={label}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => !on && onPick(v)}
            className={`flex h-16 flex-col items-center justify-center rounded-lg text-body font-bold ${on ? "bg-navy text-white" : "bg-surface shadow-[inset_0_0_0_1px_var(--color-border)]"}`}
          >
            {label}
            <span className={`text-caption font-medium ${on ? "text-white/80" : "text-sub"}`}>{sub}</span>
          </button>
        );
      })}
    </div>
  );
}
