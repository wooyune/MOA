"use client";

import { useState } from "react";
import TimeRangePicker from "@/components/calendar/TimeRangePicker";
import Button from "@/components/common/Button";
import Sheet from "@/components/common/Sheet";
import { clock } from "@/lib/avail";

const QUICK = [
  { label: "19~23시", start: 19 * 60, end: 23 * 60 },
  { label: "20~24시", start: 20 * 60, end: 24 * 60 },
  { label: "13~18시", start: 13 * 60, end: 18 * 60 },
  { label: "20시~다음 날 2시", start: 20 * 60, end: 26 * 60 },
];

/** 날짜별 [시간 지정]. 평소 시간(시작 시간대)과 달리 이 시간 안에서 시작하고 끝나는 모임만 추천 */
export default function TimeSheet({ who, initial, saveLabel, onSave, onClose }: { who: string; initial: { start: number; end: number }; saveLabel: string; onSave: (t: { start: number; end: number }) => void; onClose: () => void }) {
  const [time, setTime] = useState(initial);
  const last = (hours: number) => time.end - hours * 60;
  return (
    <Sheet
      open
      onClose={onClose}
      title="참여 가능한 시간"
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" className="shrink-0" onClick={onClose}>
            취소
          </Button>
          <Button block onClick={() => onSave(time)}>
            {saveLabel}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        <p className="text-[13px] font-semibold text-sub">{who}</p>
        <TimeRangePicker start={time.start} end={time.end} quick={QUICK} onChange={(start, end) => setTime({ start, end })} />
        <div className="rounded-xl bg-cream p-3.5">
          <p className="text-[13px] font-bold">이 시간 안에 시작해서 끝나는 모임만 추천해요</p>
          <dl className="mt-1.5 flex flex-col gap-1 text-[13px]">
            {[2, 3, 4, 5].map((h) => (
              <div key={h} className="flex justify-between gap-2">
                <dt className="text-sub">{h}시간 모임</dt>
                <dd className={last(h) < time.start ? "text-sub" : "font-semibold"}>{last(h) < time.start ? "추천 안 함" : last(h) === time.start ? `${clock(time.start)} 시작` : `${clock(time.start)}~${clock(last(h))} 시작`}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Sheet>
  );
}
