"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Chip from "@/components/common/Chip";
import Sheet from "@/components/common/Sheet";
import Switch from "@/components/common/Switch";
import MonthPicker from "@/components/calendar/MonthPicker";
import { EMPTY_FILTER, type RecordFilter } from "@/lib/records/search";
import {roles,type Collection } from "@/lib/records/types";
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
          <label>내 역할<select className="mt-1 block w-full rounded-lg bg-fill p-3" value={f.role??""} onChange={e=>setF({...f,role:e.target.value})}><option value="">전체</option>{Object.entries(roles).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
          <label>함께한 사람<input className="mt-1 block w-full rounded-lg bg-fill p-3" value={f.person??""} onChange={e=>setF({...f,person:e.target.value})} placeholder="이름 또는 닉네임"/></label>
          <label>별점<select className="mt-1 block w-full rounded-lg bg-fill p-3" value={f.stars??0} onChange={e=>setF({...f,stars:Number(e.target.value)})}><option value="0">전체</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}점 이상</option>)}</select></label>
          <Switch label="후기를 쓴 기록만" checked={!!f.reviewed} onChange={reviewed=>setF({...f,reviewed})}/>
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
