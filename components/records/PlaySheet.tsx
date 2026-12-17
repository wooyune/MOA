"use client";

import DurationInput from "./DurationInput";
import { useState } from "react";
import {SessionNotes} from "./People";
import Button from "@/components/common/Button";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import TimeRangePicker from "@/components/calendar/TimeRangePicker";
import { playDateLabel } from "@/lib/records/search";
import { deletePlay, loadRecords, updatePlays } from "@/lib/records/store";
import type { Play, PlayStatus } from "@/lib/records/types";
import { endLabel, hhmm } from "@/lib/time";
import DatePrecisionPicker, { type PreciseDate } from "./DatePrecisionPicker";
import { RadioList } from "./parts";

export const STATUS_LABEL: Record<PlayStatus, string> = {
  auto: "자동 기록 · 확인 전",
  confirmed: "참여했어요",
  not_played: "플레이하지 않음",
  excluded: "기록에서 제외",
};

export const timeLabel = (p: Pick<Play, "start_min" | "end_min">) =>
  p.start_min == null || p.end_min == null ? null : `${hhmm(p.start_min)}~${endLabel(p.end_min, { short: true })}`;

/** L-06 회차 (1단계): 상태 · 시간 고치기 · 이 회차만 제외. 역할·참여자·후기 */
export default function PlaySheet({ play, seq, onClose }: { play: Play; seq: number | null; onClose: () => void }) {
  const toast = useToast();
  const [notes,setNotes]=useState(play);
  const manual = play.source_type === "manual" || play.source_type === "shared";
  const [status, setStatus] = useState<PlayStatus>(play.status);
  const [time, setTime] = useState<{ start: number; end: number } | null>(play.start_min != null && play.end_min != null ? { start: play.start_min, end: play.end_min } : null);
  const [dur, setDur] = useState<number | null>(play.play_minutes ?? null);
  const [when, setWhen] = useState<PreciseDate>({ date: play.date, date_precision: play.date_precision });
  const [busy, setBusy] = useState(false);

  const timeChanged = (time?.start ?? null) !== play.start_min || (time?.end ?? null) !== play.end_min;
  const dateChanged = when.date !== play.date || when.date_precision !== play.date_precision;

  const save = async () => {
    setBusy(true);
    const patch: Partial<Play> = {};
    const {role,character,memo,review,seq_override,people,campaign}=notes;
    const fields={role,character,memo,review,seq_override,people,campaign};
    if(Object.entries(fields).some(([k,v])=>v!==play[k as keyof Play])){
      Object.assign(patch,fields);
      if(status==="auto") patch.status="confirmed";
    }
    if (status !== play.status) patch.status = status;
    const day = manual ? when.date_precision === "day" : true;
    if (manual && dateChanged) Object.assign(patch, { date: when.date, date_precision: when.date_precision });
    if (timeChanged || (manual && !day)) {
      Object.assign(patch, { start_min: day && time ? time.start : null, end_min: day && time ? time.end : null });
      if (!manual) patch.time_edited = true;
    }
    // 시작~끝 시간이 있으면 그 시간이 플레이 시간. 없을 때만 직접 넣은 값을 남김
    const hasTime = !!time && (!manual || when.date_precision === "day");
    const nextDur = hasTime ? null : dur;
    if (nextDur !== (play.play_minutes ?? null)) patch.play_minutes = nextDur;
    try {
      if (Object.keys(patch).length) await updatePlays([play.id], patch);
      const prev = play.status;
      onClose();
      if (patch.status === "excluded" || patch.status === "not_played")
        toast(patch.status === "excluded" ? "기록에서 뺐어요 · 원본 일정은 유지돼요" : "플레이하지 않은 회차로 바꿨어요", {
          label: "되돌리기",
          onClick: () => void updatePlays([play.id], { status: prev }).catch(() => {}),
        });
      else toast("회차를 저장했어요");
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  const resetTime = async () => {
    setBusy(true);
    try {
      await updatePlays([play.id], { time_edited: false });
      await loadRecords({ force: true });
      toast("원본 일정 시간으로 되돌렸어요");
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Sheet full
      open
      z="z-[60]"
      onClose={onClose}
      title={`${seq ? `${seq}회 · ` : ""}${playDateLabel(play)}${timeLabel(play) ? ` ${timeLabel(play)}` : ""}`}
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button block loading={busy} onClick={save}>
            저장
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-1">
        {play.src_title && <p className="text-caption text-sub">원본 일정: {play.src_title}</p>}
        <SessionNotes value={notes} set={setNotes}/>
        <RadioList
          label="이 회차"
          options={[
            ...(play.status === "auto" ? [{ key: "auto" as const, label: "확인 전", desc: "일정으로 자동으로 들어온 기록이에요" }] : []),
            { key: "confirmed", label: "참여했어요" },
            { key: "not_played", label: "플레이하지 않았어요", desc: "목록·통계에서 빠지고 제외한 기록에 남아요" },
            { key: "excluded", label: "기록에서 제외", desc: "원본 일정은 그대로예요. 다시 수집되지 않아요" },
          ]}
          value={status}
          onPick={setStatus}
        />
        {manual && <DatePrecisionPicker value={when} onChange={setWhen} />}
        {(!manual || when.date_precision === "day") && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold">시간</span>
              {time ? (
                <button type="button" onClick={() => setTime(null)} className="h-9 text-caption font-semibold text-sub">
                  시간 빼기
                </button>
              ) : (
                <button type="button" onClick={() => setTime({ start: 19 * 60, end: 22 * 60 })} className="h-9 text-caption font-semibold text-navy">
                  시간 넣기
                </button>
              )}
            </div>
            {time && <TimeRangePicker start={time.start} end={time.end} onChange={(start, end) => setTime({ start, end })} />}
            {!time && <DurationInput value={dur} onChange={setDur} />}
            {!manual && play.time_edited && (
              <button type="button" disabled={busy} onClick={resetTime} className="h-11 self-start text-caption font-semibold text-navy">
                원본 일정 시간으로 되돌리기
              </button>
            )}
          </div>
        )}
        {manual && when.date_precision !== "day" && <DurationInput value={dur} onChange={setDur} />}
        {(manual || play.source_gone) && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              try {
                await deletePlay(play.id);
                toast("회차를 지웠어요");
                onClose();
              } catch (e) {
                toast((e as Error).message);
              }
            }}
            className="h-11 self-start text-body font-bold text-danger-text"
          >
            이 회차 지우기
          </button>
        )}
      </div>
    </Sheet>
  );
}
