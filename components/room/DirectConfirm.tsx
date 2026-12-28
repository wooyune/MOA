"use client";

import { useState } from "react";
import MiniCalendar from "@/components/calendar/MiniCalendar";
import Wheel, { WheelPanel } from "@/components/calendar/Wheel";
import Button from "@/components/common/Button";
import Sheet from "@/components/common/Sheet";
import Switch from "@/components/common/Switch";
import { roomSpan } from "@/lib/roomDays";
import { addDays, dateLabel, endLabel, hhmm, nowMin, today, type DateStr } from "@/lib/time";
import { names, Note, shortText } from "./RoomParts";
import { dayFacts, missing, type Board } from "./useBoard";

const HOURS = Array.from({ length: 24 }, (_, i) => `${i}시`);
const MINUTES = ["00분", "30분"];

/**
 * 방장이 날짜와 시간을 직접 정해 확정. 추천에 없는 날, 조율 기간 밖, 아직 모두 응답하지 않은 때도 됨.
 * change면 확정된 채로 날짜·시간만 바꿈. (이미 말로 정한 날을 멤버가 각자 일정에 넣으면 그날이 추천에서 빠지기 때문)
 */
export default function DirectConfirm({ b, change, onConfirm, onClose }: { b: Board; /** 확정된 일정을 다시 조율하지 않고 바꿀 때 */ change?: boolean; onConfirm: (date: DateStr, start: number | null) => Promise<void>; onClose: () => void }) {
  const { room } = b;
  const [date, setDate] = useState<DateStr | null>(change ? room.confirmed_date : null);
  const [start, setStart] = useState((!change || b.own === "date" ? null : room.confirmed_start) ?? 19 * 60);
  const [later, setLater] = useState(b.own === "date" && !change);
  const [busy, setBusy] = useState(false);
  const inside = !!date && roomSpan(room).includes(date);
  const past = !later && date === today() && start < nowMin();
  const ok = !inside || !date ? [] : later ? dayFacts(b, date).byDay : b.time.startsOn(date)[start / 30].ok;
  const { no, unset } = inside && date ? missing(b.day, date, ok) : { no: [], unset: [] };
  const same = !!change && date === room.confirmed_date && (later ? b.own === "date" : b.own === "time" && start === room.confirmed_start);
  const waiting = change ? 0 : room.room_members.filter((m) => !m.submitted_at).length;
  const short = change ? "" : shortText(b.day, room.room_members.length);
  const note = !date || same
    ? ""
    : [
        !inside
          ? "조율 기간 밖의 날이라 누가 되는지는 알 수 없어요."
          : no.length
            ? `지금 응답으로는 ${names(b.day, no)}님이 어려워요. 이미 이 약속을 자기 일정에 넣었다면 그렇게 보일 수 있어요.`
            : "",
        unset.length ? `${names(b.day, unset)}님은 이날을 아직 정하지 않았어요.` : "",
        waiting ? `아직 응답하지 않은 멤버가 ${waiting}명 있어요.` : "",
      ]
        .filter(Boolean)
        .join(" ");
  return (
    <Sheet
      open
      onClose={onClose}
      title={change ? "날짜 · 시간 바꾸기" : "날짜를 직접 정하기"}
      footer={
        <Button
          size="lg"
          block
          loading={busy}
          disabled={!date || past || same}
          onClick={async () => {
            if (!date) return;
            setBusy(true);
            await onConfirm(date, later ? null : start);
            setBusy(false);
          }}
        >
          {!date ? "날짜를 골라 주세요" : past ? "이미 지난 시간이에요" : same ? "지금 확정된 일정이에요" : `${dateLabel(date)}${later ? "" : ` ${hhmm(start)}`}${change ? "로 바꾸기" : " 확정하기"}`}
        </Button>
      }
    >
      <MiniCalendar value={date} onChange={setDate} min={today()} max={addDays(today(), 365)} initialMonth={date ?? roomSpan(room)[0] ?? today()} />
      {note && (
        <div className="pt-2">
          <Note tone="keep">{note}</Note>
        </div>
      )}
      <div className="mt-2 border-t border-line">
        <Switch label="시간은 나중에 정하기" description="날짜만 확정해요. 그날은 다른 모임 추천에서 하루 종일 빠져요" checked={later} onChange={setLater} />
      </div>
      {!later && (
        <div className="flex flex-col gap-1.5 pt-1">
          <p className="flex justify-between text-[13px]">
            <span className="font-semibold">시작 시간</span>
            <span className="text-sub">
              {hhmm(start)}~{endLabel(start + room.playtime_min)}
            </span>
          </p>
          <WheelPanel>
            <Wheel label="시작 시" items={HOURS} index={Math.floor(start / 60)} onPick={(i) => setStart(i * 60 + (start % 60))} />
            <Wheel label="시작 분" items={MINUTES} index={start % 60 ? 1 : 0} onPick={(i) => setStart(start - (start % 60) + i * 30)} />
          </WheelPanel>
        </div>
      )}
      <div className="flex flex-col gap-2 pt-3">
        {short && <Note tone="keep">{short}</Note>}
        <Note>{change ? "참여한 회원의 캘린더에서 이 모임이 바로 바뀌고 알림이 가요. 낸 응답은 그대로예요. 모두에게 되는 날을 다시 찾으려면 [다시 조율하기]를 쓰세요." : "확정하면 지금 참여한 회원의 캘린더에 들어가고 알림이 가요. 낸 응답은 그대로 남고, 일정 관리에서 다시 조율할 수 있어요."}</Note>
      </div>
    </Sheet>
  );
}
