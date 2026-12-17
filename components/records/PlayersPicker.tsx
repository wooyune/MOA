"use client";
import { useState } from "react";
import Chip from "@/components/common/Chip";

const PRESETS = [1, 2, 3, 4, 5, 6];

/** 몇 인 작품인지: 1~6인 칩 + [직접 입력]. 누른 칩을 다시 누르면 지움 */
export default function PlayersPicker({ value, onChange }: { value: number | null; onChange: (n: number | null) => void }) {
  const [custom, setCustom] = useState(value != null && !PRESETS.includes(value));
  return (
    <div className="flex flex-col gap-1.5">
      <span>몇 인 작품인가요?</span>
      <div role="group" aria-label="인원" className="flex flex-wrap gap-1.5">
        {PRESETS.map((n) => (
          <Chip
            key={n}
            selected={!custom && value === n}
            onClick={() => {
              setCustom(false);
              onChange(value === n && !custom ? null : n);
            }}
          >
            {n}인
          </Chip>
        ))}
        <Chip
          selected={custom}
          onClick={() => {
            setCustom(!custom);
            onChange(null);
          }}
        >
          직접 입력
        </Chip>
      </div>
      {custom && (
        <label className="flex items-center gap-2">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={99}
            aria-label="인원 직접 입력"
            placeholder="예: 8"
            className="block min-h-11 w-24 rounded-lg bg-fill p-3 text-body text-ink"
            value={value ?? ""}
            onChange={(e) => {
              const n = Math.trunc(Number(e.target.value));
              onChange(n >= 1 && n <= 99 ? n : null);
            }}
          />
          인
        </label>
      )}
    </div>
  );
}

export const playersLabel = (n: number | null | undefined) => (n ? `${n}인` : null);
