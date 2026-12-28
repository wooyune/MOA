"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { countText, NONE, runs, ticks } from "@/lib/adminStats";
import type { DateStr } from "@/lib/time";

const W = 640, H = 200, TOP = 10, BOTTOM = 8;
const md = (day: DateStr) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`;

/** 날마다 한 값인 선 그래프. 자료 없는 날은 회색 칸이고 선을 잇지 않음. 가리키거나 좌우 키로 하루씩, 표로도 볼 수 있음 */
export default function DayChart({ label, days, idle }: { label: string; days: readonly { day: DateStr; n: number | null }[]; idle: string }) {
  const [picked, setPicked] = useState<number | null>(null);
  const last = days.length - 1;
  const at = picked === null ? null : Math.min(picked, last);
  const scale = ticks(Math.max(0, ...days.map((d) => d.n ?? 0)));
  const x = (i: number) => (i / last) * W;
  const y = (n: number) => H - BOTTOM - (n / scale[3]) * (H - TOP - BOTTOM);
  const say = (i: number) => `${md(days[i].day)} · ${countText(days[i].n)}`;
  const parts = runs(days);

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPicked(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last))));
  };
  const key = (e: KeyboardEvent) => {
    const now = at ?? last;
    const to = { ArrowLeft: now - 1, ArrowRight: at === null ? last : now + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setPicked(Math.max(0, Math.min(last, to)));
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <div aria-hidden className="relative w-7 shrink-0 text-right text-caption tabular-nums text-sub">
          {scale.map((n) => (
            <span key={n} className="absolute right-0 -translate-y-1/2" style={{ top: `${(y(n) / H) * 100}%` }}>
              {n}
            </span>
          ))}
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label={`${label}, 날짜 고르기`}
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={at ?? last}
          aria-valuetext={say(at ?? last)}
          onKeyDown={key}
          onPointerDown={point}
          onPointerMove={point}
          onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}
          className="h-[200px] min-w-0 flex-1 touch-pan-y"
        >
          <svg aria-hidden viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="size-full overflow-visible">
            {parts.map(
              (r) =>
                r.empty && <rect key={r.from} data-empty x={x(Math.max(0, r.from - 0.5))} width={x(Math.min(last, r.to + 0.5)) - x(Math.max(0, r.from - 0.5))} y={TOP} height={H - TOP - BOTTOM} className="fill-fill" />,
            )}
            {scale.map((n) => (
              <line key={n} x1={0} x2={W} y1={y(n)} y2={y(n)} vectorEffect="non-scaling-stroke" className="stroke-line" />
            ))}
            {parts.map(
              (r) =>
                !r.empty && (
                  <path
                    key={r.from}
                    data-line
                    d={r.from === r.to ? `M${x(r.from)} ${y(days[r.from].n!)}h0` : "M" + days.slice(r.from, r.to + 1).map((d, i) => `${x(r.from + i)} ${y(d.n!)}`).join("L")}
                    fill="none"
                    strokeWidth={r.from === r.to ? 8 : 2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    className="stroke-navy"
                  />
                ),
            )}
            {at !== null && (
              <>
                <line x1={x(at)} x2={x(at)} y1={TOP} y2={H - BOTTOM} vectorEffect="non-scaling-stroke" className="stroke-ink" />
                {days[at].n !== null && <path d={`M${x(at)} ${y(days[at].n!)}h0`} strokeWidth={9} strokeLinecap="round" vectorEffect="non-scaling-stroke" className="stroke-navy" />}
              </>
            )}
          </svg>
        </div>
      </div>
      <div className="flex justify-between gap-2 pl-9 text-caption text-sub">
        <span>{md(days[0].day)}</span>
        {parts.some((r) => r.empty) && (
          <span className="flex items-center gap-1">
            <span aria-hidden className="size-2.5 rounded-2xs border border-border bg-fill" />
            {NONE}
          </span>
        )}
        <span>{md(days[last].day)}</span>
      </div>
      <p className="min-h-6 text-sm font-semibold tabular-nums">{at === null ? idle : say(at)}</p>
      <details>
        <summary className="flex h-11 cursor-pointer items-center text-[13px] font-bold text-navy">표로 보기</summary>
        <div tabIndex={0} role="region" aria-label={`${label} 표`} className="max-h-64 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface text-left text-[13px] text-sub">
              <tr>
                <th className="py-2 font-semibold">날짜</th>
                <th className="py-2 pr-2 text-right font-semibold">연 회원</th>
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((d) => (
                <tr key={d.day} className="border-t border-line">
                  <td className="py-2">{md(d.day)}</td>
                  <td className={`py-2 pr-2 text-right tabular-nums ${d.n === null ? "text-sub" : ""}`}>{countText(d.n)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
