"use client";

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
      <div className="flex flex-wrap items-center gap-1.5">
        {PLAY_CHIPS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={play === p}
            onClick={() => setPlay(p)}
            className={`h-9 rounded-full px-3.5 text-[13px] ${play === p ? "bg-navy font-bold text-white" : "bg-fill font-semibold"}`}
          >
            {p / 60}시간
          </button>
        ))}
        <div className="ml-auto flex h-9 items-center rounded-full bg-surface shadow-[inset_0_0_0_1.5px_var(--color-border)]">
          <button type="button" aria-label="30분 줄이기" disabled={!play || play <= 30} onClick={() => setPlay(Math.max(30, (play ?? 60) - 30))} className="flex size-9 items-center justify-center text-ink disabled:text-faint">
            −
          </button>
          <span className="min-w-[68px] text-center text-[13px] font-bold" aria-live="polite">
            {play ? durationLabel(play) : "-"}
          </span>
          <button type="button" aria-label="30분 늘리기" disabled={!!play && play >= 720} onClick={() => setPlay(Math.min(720, (play ?? 0) + 30))} className="flex size-9 items-center justify-center text-ink disabled:text-faint">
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
