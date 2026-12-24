"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import Switch from "@/components/common/Switch";
import { MODE_NAME } from "@/lib/avail";
import { dateLabel, durationLabel, endLabel, hhmm, type DateStr } from "@/lib/time";
import { StartChips } from "./RoomBoard";
import { names, Note, Pairs, shortText } from "./RoomParts";
import { dayFacts, missing, type Board } from "./useBoard";

/** 이 일정으로 확정할까요? 고른 시간으로 시작하고, [시간 변경]을 누르면 시작 시간을 고름. [시간은 나중에 정하기]는 날짜만 확정 */
export default function ConfirmSheet({ b, date, start: from, onConfirm, onClose }: { b: Board; date: DateStr; start: number | null; onConfirm: (start: number | null) => Promise<void>; onClose: () => void }) {
  const { room } = b;
  const time: Board = { ...b, view: "time" };
  const [later, setLater] = useState(b.own === "date");
  const [picked, setPicked] = useState(from);
  const [busy, setBusy] = useState(false);
  const [change, setChange] = useState(false);
  const f = dayFacts(time, date, picked);
  const ok = later ? f.byDay : f.ok;
  const { no, unset } = missing(b.day, date, ok);
  const all = no.length + unset.length === 0;
  /** 고른 시간에 되는 사람이 없으면 [시간 변경]을 누르지 않아도 고를 수 있게 펼침 */
  const pickOpen = !later && (change || ok.length === 0);
  const impossible = !later && f.start === null;
  const short = shortText(b.day, room.room_members.length);
  const guests = room.room_members.some((m) => m.guest);
  return (
    <Sheet
      open
      onClose={onClose}
      title="이 일정으로 확정할까요?"
      footer={
        <Button
          size="lg"
          block
          loading={busy}
          disabled={impossible}
          onClick={async () => {
            setBusy(true);
            await onConfirm(later ? null : f.start);
            setBusy(false);
          }}
        >
          {all ? "확정하기" : "그래도 확정하기"}
        </Button>
      }
    >
      <h3 className="text-title2">
        {dateLabel(date)}
        <br />
        {!later && f.start !== null ? (
          <span className="flex flex-wrap items-center gap-x-1">
            <span aria-live="polite">
              {hhmm(f.start)}~{endLabel(f.start + room.playtime_min)}
            </span>
            {ok.length > 0 && (
              <button type="button" aria-expanded={pickOpen} onClick={() => setChange(!change)} className="flex h-11 items-center px-2 text-sm font-bold text-navy">
                {pickOpen ? "접기" : "시간 변경"}
                <Icon name="down" size={16} className={pickOpen ? "rotate-180" : ""} />
              </button>
            )}
          </span>
        ) : later ? (
          "시간 미정"
        ) : (
          "함께할 수 있는 시간이 없어요"
        )}
      </h3>
      {pickOpen && (
        <div className="pt-1">
          <StartChips b={time} date={date} value={f.start} onChange={setPicked} />
        </div>
      )}
      <div className="flex flex-col gap-3 py-3">
        <Pairs
          rows={[
            ["모임", room.name],
            ["방식", `${room.meet_mode ? MODE_NAME[room.meet_mode] : "온라인 · 오프라인 미정"} · ${durationLabel(room.playtime_min)}`],
            ["가능", `${ok.length}명${ok.length ? ` · ${names(b.day, ok)}` : ""}`],
            ...(no.length ? ([["어려움", `${no.length}명 · ${names(b.day, no)}`]] as [string, string][]) : []),
            ...(unset.length ? ([["안 정함", `${unset.length}명 · ${names(b.day, unset)}`]] as [string, string][]) : []),
          ]}
        />
      </div>
      <div className="border-t border-line">
        <Switch label="시간은 나중에 정하기" description="날짜만 확정해요. 그날은 다른 모임 추천에서 하루 종일 빠져요" checked={later} onChange={setLater} />
      </div>
      <div className="flex flex-col gap-2 pt-3">
        {short && <Note tone="keep">{short}</Note>}
        <Note tone={all ? "routine" : "keep"}>
          {no.length ? `${names(b.day, no)}님은 이때 어렵다고 했어요. ` : ""}
          {unset.length ? `${names(b.day, unset)}님은 이날을 아직 정하지 않았어요. ` : ""}
          {short ? "확정하면 참여한 회원에게 알림이 가요." : "확정하면 회원 모두의 캘린더에 들어가고 알림이 가요."}{guests ? " 게스트는 링크에서 확인해요." : ""}
        </Note>
      </div>
    </Sheet>
  );
}
