"use client";

import { useId } from "react";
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
  today,
  selected,
  off,
  size = 40,
}: {
  colors: string[];
  today?: boolean;
  selected?: boolean;
  off?: boolean;
  size?: number;
}) {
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
    <svg viewBox="-1.5 -1.5 27 27" width={size} height={size} aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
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
