"use client";

const MINS = [0, 10, 15, 20, 30, 40, 45, 50];
const box = "block min-h-11 rounded-lg bg-fill px-3 text-body text-ink";

/** 플레이 시간 직접 넣기 (시작~끝 시간이 없는 회차). 0시간 0분이면 비움(null) */
export default function DurationInput({ value, onChange }: { value: number | null; onChange: (min: number | null) => void }) {
  const h = value ? Math.floor(value / 60) : 0;
  const m = value ? value % 60 : 0;
  const set = (hh: number, mm: number) => {
    const total = Math.max(0, Math.min(48, hh)) * 60 + mm;
    onChange(total > 0 ? Math.min(total, 2880) : null);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold">플레이 시간</span>
      <div className="flex items-center gap-2 text-sm">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={48}
          aria-label="플레이 시간(시간)"
          placeholder="0"
          className={box + " w-20"}
          value={h || ""}
          onChange={(e) => set(Math.trunc(Number(e.target.value)) || 0, m)}
        />
        시간
        <select aria-label="플레이 시간(분)" className={box + " w-24"} value={MINS.includes(m) ? m : 0} onChange={(e) => set(h, Number(e.target.value))}>
          {MINS.map((n) => (
            <option key={n} value={n}>
              {n}분
            </option>
          ))}
        </select>
      </div>
      <span className="text-caption text-sub">시간을 모르면 얼마나 했는지만 적어도 돼요.</span>
    </div>
  );
}
