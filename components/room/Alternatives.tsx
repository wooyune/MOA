"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/common/Button";
import Sheet from "@/components/common/Sheet";
import { alternatives } from "@/lib/alternatives";
import { nextRoom } from "@/lib/records/roomDraft";
import { isDateOnly, PREF_OPTIONS, type DayStat } from "@/lib/room";
import { addDays, addMonths, durationLabel, hhmm, monthEnd, shortDate, today, type DateStr } from "@/lib/time";
import { Line } from "./RoomParts";
import type { Board } from "./useBoard";

/** 조건을 바꾸면: 선호 시간 밖 · 플레이타임 30분 줄이기 · 한 명 없이 · 기간을 늘려 새 모임. 보기만 하고 설정은 바꾸지 않음 */
export default function Alternatives({ b, me, onDay, onSettings, onClose }: { b: Board; me: string; onDay: (d: DateStr) => void; onSettings: () => void; onClose: () => void }) {
  const { room, data, calc } = b;
  const router = useRouter();
  const result = useMemo(() => alternatives({ ...room, use_time: b.view === "time" }, calc, data.avail, data.busy), [room, b.view, calc, data]);
  const nextEnd = addDays(room.range_end, 7);
  const canExtend = nextEnd >= today() && nextEnd <= monthEnd(addMonths(today(), 12));
  const extend = () => {
    const ids = room.room_members.filter((m) => !m.guest && m.user_id !== me).map((m) => m.user_id);
    router.push(
      nextRoom(me, ids, room.game, {
        time: !isDateOnly(room),
        mode: room.meet_mode,
        play: room.playtime_min,
        capacity: calc.total,
        pref: PREF_OPTIONS.find((p) => p.start === room.pref_start && p.end === room.pref_end)?.key,
        start: room.range_start > today() ? room.range_start : today(),
        end: nextEnd,
      }),
    );
  };
  const text = (days: DayStat[]) => `${days.slice(0, 3).map((d) => `${shortDate(d.date)}${b.view === "time" && d.start !== null ? ` ${hhmm(d.start)}` : ""}`).join(", ")}${days.length > 3 ? ` 외 ${days.length - 3}일` : ""}`;
  const time = b.view === "time" && result;
  const none = !result || (!result.flexible.length && !result.shorter.length);
  return (
    <Sheet
      open
      onClose={onClose}
      title="조건을 바꾸면"
      footer={
        <Button size="lg" block variant="soft" onClick={onSettings}>
          모임 설정에서 바꾸기
        </Button>
      }
    >
      {time && result.flexible.length > 0 && <Line title="선호 시작 시간대 밖이면" sub={`모두 되는 날이 ${result.flexible.length}일 있어요: ${text(result.flexible)}`} />}
      {time && result.shorter.length > 0 && <Line title={`플레이타임을 ${durationLabel(room.playtime_min - 30)}으로 줄이면`} sub={`모두 되는 날이 ${result.shorter.length}일 있어요: ${text(result.shorter)}`} />}
      {none && <p className="py-2 text-[13px] text-sub">시간 조건을 바꿔도 모두 되는 날은 없어요.</p>}
      {result && result.fewer.length > 0 && <Line title="한 명 없이 진행하면" sub={`되는 날이 ${result.fewer.length}일 있어요: ${text(result.fewer)}`} label="한 명 없이 되는 첫 날 보기" onClick={() => onDay(result.fewer[0].date)} />}
      {canExtend && <Line title="기간을 1주 늘려 새 모임 준비하기" sub="새 방에서 다시 응답받아요. 이 방은 그대로예요" onClick={extend} />}
      <p className="pt-2 text-[13px] text-sub">여기서 보기만 해서는 설정이 바뀌지 않아요.</p>
    </Sheet>
  );
}
