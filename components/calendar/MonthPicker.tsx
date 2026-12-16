"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Sheet from "@/components/common/Sheet";
import { monthStart, today, type DateStr } from "@/lib/time";
import Wheel, { WheelPanel } from "./Wheel";

const ym = (s: DateStr) => [Number(s.slice(0, 4)), Number(s.slice(5, 7))] as const;
const toMonth = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-01` as DateStr;

/** 달력 제목(2026년 12월)을 누르면 열리는 년·월 휠. 위아래로 굴려 고르고 [이동] */
export default function MonthPicker({ month, min, max, onPick, onClose }: { month: DateStr; min?: DateStr; max?: DateStr; onPick: (m: DateStr) => void; onClose: () => void }) {
  const [ty] = ym(today());
  const lo = min ? ym(monthStart(min)) : ([ty - 5, 1] as const);
  const hi = max ? ym(monthStart(max)) : ([ty + 5, 12] as const);
  const years = Array.from({ length: hi[0] - lo[0] + 1 }, (_, i) => lo[0] + i);
  const [y0, m0] = ym(monthStart(month));
  const [y, setY] = useState(y0);
  const [m, setM] = useState(m0);
  // 고를 수 있는 범위 밖이면 가장 가까운 달로
  const clamp = (yy: number, mm: number): DateStr => {
    const v = toMonth(yy, mm);
    if (v < toMonth(lo[0], lo[1])) return toMonth(lo[0], lo[1]);
    if (v > toMonth(hi[0], hi[1])) return toMonth(hi[0], hi[1]);
    return v;
  };
  const target = clamp(y, m);
  return (
    <Sheet
      open
      z="z-[70]"
      onClose={onClose}
      title="년·월 고르기"
      footer={
        <Button block onClick={() => onPick(target)}>
          {`${ym(target)[0]}년 ${ym(target)[1]}월로 이동`}
        </Button>
      }
    >
      <div className="pb-1">
        <WheelPanel>
          <Wheel label="년" items={years.map((v) => `${v}년`)} index={Math.max(0, years.indexOf(y))} onPick={(i) => setY(years[i])} />
          <Wheel label="월" items={Array.from({ length: 12 }, (_, i) => `${i + 1}월`)} index={m - 1} onPick={(i) => setM(i + 1)} />
        </WheelPanel>
      </div>
    </Sheet>
  );
}
