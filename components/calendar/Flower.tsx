"use client";

import { useId } from "react";
import type { DayStatus } from "@/lib/avail";
import { SCALLOP_PATH } from "@/lib/icons";

/** 꽃 색: 일정 색 키(red…) → CSS 변수. null = 회색 기본, "meeting" = 확정 모임 */
export const flowerColor = (c: string | null | undefined) =>
  c === "meeting" ? "var(--color-navy)" : c ? `var(--color-ev-${c})` : "var(--color-gray-strong)";

/**
 * C-01 홈 캘린더 꽃 (MOA 로고 모양). 색이 여럿이면 꽃잎을 나눠 섞어요(최대 4색).
 * 빈 날은 연한 회색 꽃, 종일 불가능은 점선 회색 꽃(일정이 있으면 그 안에 일정 색). 오늘은 가운데 라임 원(로고처럼), 고른 날은 남색 테두리.
 */
export default function Flower({
  colors,
  status,
  today,
  selected,
  off,
  size = 40,
}: {
  colors: string[];
  /** 홈 [모임 가능일]: 일정 색 대신 그날 상태 */
  status?: DayStatus;
  today?: boolean;
  selected?: boolean;
  off?: boolean;
  size?: number;
}) {
  if (status) return <StatusFlower status={status} today={today} selected={selected} size={size} />;
  return <ColorFlower colors={colors} today={today} selected={selected} off={off} size={size} />;
}

/** 모임방 달력 색. few = 응답이 적어 아직 색을 칠하지 않음 */
export type RoomTone = "all" | "one" | "min" | "low" | "few" | "confirmed" | "none";
export const ROOM_TONE: Record<RoomTone, { fill: string; text: string; sub: string }> = {
  all: { fill: "var(--color-navy)", text: "text-white", sub: "text-navy" },
  confirmed: { fill: "var(--color-navy)", text: "text-white", sub: "text-navy" },
  one: { fill: "var(--color-sky)", text: "text-ink", sub: "text-ink" },
  min: { fill: "var(--color-sky-light)", text: "text-ink", sub: "text-sub" },
  low: { fill: "var(--color-fill)", text: "text-gray-text", sub: "text-sub" },
  few: { fill: "var(--color-surface)", text: "text-ink", sub: "text-sub" },
  none: { fill: "var(--color-fill)", text: "text-gray-text", sub: "text-sub" },
};

/** 모임방 날짜 꽃: 모두 가능 남색 / 1명 어려움 하늘 / 최소 인원 이상 연하늘 / 그 아래 회색 */
export function RoomFlower({ tone, today, selected, size = 38 }: { tone: RoomTone; today?: boolean; selected?: boolean; size?: number }) {
  return (
    <svg viewBox="-1.5 -1.5 27 27" width={size} height={size} aria-hidden className={BOX}>
      <path d={SCALLOP_PATH} fill={ROOM_TONE[tone].fill} {...(tone === "few" && { stroke: "var(--color-gray-strong)", strokeWidth: 0.9, strokeDasharray: "1.6 1.2" })} />
      {today && <circle cx="12" cy="12" r="5.6" fill={tone === "all" || tone === "confirmed" ? "var(--color-ink)" : "var(--color-lime)"} />}
      {selected && <path d={SCALLOP_PATH} fill="none" stroke="var(--color-ink)" strokeWidth="1.5" />}
    </svg>
  );
}

const BOX = "pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2";

/** 모임 가능일 상태 꽃: 가능 라임 / 일부 가능 반반 하늘 / 불가능 점선 회색 + ✕ / 아직 안 정함 흰색 테두리 */
export function StatusFlower({ status, today, selected, size = 40 }: { status: DayStatus; today?: boolean; selected?: boolean; size?: number }) {
  const id = useId();
  const fill = { ok: "var(--color-lime)", part: "var(--color-sky-light)", none: "var(--color-fill)", unset: "var(--color-surface)" }[status];
  return (
    <svg viewBox="-1.5 -1.5 27 27" width={size} height={size} aria-hidden className={BOX}>
      <path
        d={SCALLOP_PATH}
        fill={fill}
        {...(status === "none" && { stroke: "var(--color-gray-strong)", strokeWidth: 0.9, strokeDasharray: "1.6 1.2" })}
        {...(status === "unset" && { stroke: "var(--color-border)", strokeWidth: 0.9 })}
      />
      {status === "part" && (
        <>
          <clipPath id={id}>
            <rect x="0" y="0" width="12" height="24" />
          </clipPath>
          <path d={SCALLOP_PATH} fill="var(--color-sky)" clipPath={`url(#${id})`} />
        </>
      )}
      {today && <circle cx="12" cy="12" r="5.6" fill="var(--color-surface)" />}
      {status === "none" && <path d="M10.6 17.6l2.8 2.8m0-2.8l-2.8 2.8" stroke="var(--color-gray-text)" strokeWidth="0.9" strokeLinecap="round" />}
      {selected && <path d={SCALLOP_PATH} fill="none" stroke="var(--color-ink)" strokeWidth="1.3" />}
    </svg>
  );
}

function ColorFlower({ colors, today, selected, off, size = 40 }: { colors: string[]; today?: boolean; selected?: boolean; off?: boolean; size?: number }) {
  const list = colors.slice(0, 4);
  const id = useId();
  const n = list.length;
  const slice = (i: number) => {
    const a0 = (i / n) * 2 * Math.PI - Math.PI / 2;
    const a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2;
    const p = (a: number) => `${(12 + 20 * Math.cos(a)).toFixed(2)} ${(12 + 20 * Math.sin(a)).toFixed(2)}`;
    return `M12 12 L${p(a0)} A20 20 0 0 1 ${p(a1)} Z`;
  };
  return (
    <svg viewBox="-1.5 -1.5 27 27" width={size} height={size} aria-hidden className={BOX}>
      {(off || n === 0) && <path d={SCALLOP_PATH} fill="var(--color-fill)" {...(off && { stroke: "var(--color-gray-strong)", strokeWidth: 0.8, strokeDasharray: "1.6 1.2" })} />}
      {n > 0 && (
        // 종일 불가능인 날은 점선 꽃 안에 작은 꽃으로: 일정이 사라져 보이지 않게
        <g transform={off ? "translate(12 12) scale(0.74) translate(-12 -12)" : undefined}>
          {n === 1 ? (
            <path d={SCALLOP_PATH} fill={list[0]} />
          ) : (
            <>
              <clipPath id={id}>
                <path d={SCALLOP_PATH} />
              </clipPath>
              <g clipPath={`url(#${id})`}>
                {list.map((c, i) => (
                  <path key={i} d={slice(i)} fill={c} />
                ))}
              </g>
            </>
          )}
        </g>
      )}
      {today && <circle cx="12" cy="12" r="5.6" fill="var(--color-lime)" />}
      {selected && <path d={SCALLOP_PATH} fill="none" stroke="var(--color-ink)" strokeWidth="1.3" />}
    </svg>
  );
}
