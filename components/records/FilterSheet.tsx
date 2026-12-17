"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Chip from "@/components/common/Chip";
import Sheet from "@/components/common/Sheet";
import Switch from "@/components/common/Switch";
import MonthPicker from "@/components/calendar/MonthPicker";
import { EMPTY_FILTER, type RecordFilter } from "@/lib/records/search";
import type { Collection } from "@/lib/records/types";
import { monthLabel, monthStart, today } from "@/lib/time";

/** L-03 고급 필터: 기간(연월) · 컬렉션 · 자동 기록 포함. 역할·사람·별점·후기는 2단계 */
export default function FilterSheet({ value, collections, onApply, onClose }: { value: RecordFilter; collections: Collection[]; onApply: (f: RecordFilter) => void; onClose: () => void }) {
  const [f, setF] = useState(value);
  const [pick, setPick] = useState<"from" | "to" | null>(null);
  const monthBox = (k: "from" | "to") => (
    <button
      type="button"
      onClick={() => setPick(k)}
      className="flex h-11 min-w-0 flex-1 items-center justify-between rounded-lg bg-surface px-3 text-body shadow-[inset_0_0_0_1.5px_var(--color-border)]"
    >
      <span className={f[k] ? "font-semibold" : "text-faint"}>{f[k] ? monthLabel(f[k]!) : k === "from" ? "처음부터" : "지금까지"}</span>
    </button>
  );
  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title="필터"
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setF({ ...EMPTY_FILTER, collection: f.collection })}>
              초기화
            </Button>
            <Button
              block
              onClick={() => {
                onApply(f);
                onClose();
              }}
            >
              적용
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4 pb-1">
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">기간</span>
            <div className="flex items-center gap-2">
              {monthBox("from")}
              <span className="text-sub">~</span>
              {monthBox("to")}
            </div>
          </div>
          {collections.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold">컬렉션</span>
              <div className="flex flex-wrap gap-1.5">
                <Chip selected={f.collection === "all"} onClick={() => setF({ ...f, collection: "all" })}>
                  전체
                </Chip>
                {collections.map((c) => (
                  <Chip key={c.id} selected={f.collection === c.id} onClick={() => setF({ ...f, collection: c.id })}>
                    {c.name}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          <Switch label="자동 기록 포함" description="끄면 [참여했어요]로 확인한 기록과 직접 넣은 기록만 보여요" checked={f.includeAuto} onChange={(includeAuto) => setF({ ...f, includeAuto })} />
        </div>
      </Sheet>
      {pick && (
        <MonthPicker
          month={f[pick] ?? monthStart(today())}
          max={monthStart(today())}
          onPick={(m) => {
            setF((cur) => {
              const next = { ...cur, [pick]: m };
              if (next.from && next.to && next.from > next.to) return pick === "from" ? { ...next, to: m } : { ...next, from: m };
              return next;
            });
            setPick(null);
          }}
          onClose={() => setPick(null)}
        />
      )}
    </>
  );
}
