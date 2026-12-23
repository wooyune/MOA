"use client";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { alternatives } from "@/lib/alternatives";
import { addDays, addMonths, monthEnd, shortDate, durationLabel, hhmm, today } from "@/lib/time";
import { nextRoom } from "@/lib/records/roomDraft";
import { isDateOnly, PREF_OPTIONS, whenLabel, type DayStat } from "@/lib/room";
import type { PaneProps } from "./RoomParts";
import Button from "@/components/common/Button";

export default function Alternatives({ data, calc, me, isHost, onDay }: PaneProps & { onDay: (date: string) => void }) {
  const { room, avail, busy } = data;
  const router = useRouter();
  const result = useMemo(() => alternatives(room, calc, avail, busy), [room, calc, avail, busy]);
  if (!result) return null;
  const nextEnd = addDays(room.range_end, 7);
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
  const option = (label: string, days: DayStat[], preview = false) =>
    days.length > 0 && (
      <div className="mt-3">
        <p className="font-bold">
          {label} · {days.length}일
        </p>
        <ul className="flex flex-wrap gap-1.5 pt-1.5">
          {days.slice(0, 3).map((d) => (
            <li key={d.date}>
              {preview ? (
                <span className="block py-1 text-caption">
                  {shortDate(d.date)} {hhmm(d.start!)} 시작
                </span>
              ) : (
                <button type="button" onClick={() => onDay(d.date)} className="rounded-lg bg-surface px-2 py-2 font-semibold text-navy">
                  {whenLabel(room, d.date, d.start!, { short: true, end: false })}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <details className="rounded-xl bg-sky-light p-4 text-sm">
      <summary className="cursor-pointer font-bold">모두 가능한 후보가 없어요 · 대안 보기</summary>
      <p className="pt-2 text-caption text-sub">{isDateOnly(room) ? "제출된 날짜로" : "제출된 시간으로"} 계산한 미리보기예요. 방 설정은 바뀌지 않아요.</p>
      {option("선호 시간 밖에서 전원 가능", result.flexible)}
      {option(durationLabel(room.playtime_min - 30) + "으로 줄이면 전원 가능", result.shorter, true)}
      {option(`${calc.total}명 중 ${calc.total - 1}명 가능`, result.fewer)}
      {!result.flexible.length && !result.shorter.length && !result.fewer.length && (
        <p className="mt-2">{isDateOnly(room) ? "인원" : "시간이나 인원"} 조건을 바꿔도 후보가 없어요. 각자 가능한 날짜를 더 추가해 보세요.</p>
      )}
      {isHost && nextEnd >= today() && nextEnd <= monthEnd(addMonths(today(), 12)) && (
        <div className="mt-3">
          <Button block variant="outline" onClick={extend}>
            기간을 1주 늘려 새 모임 준비
          </Button>
          <p className="mt-2 text-caption text-sub">추가 기간은 새 방에서 다시 응답받아요. 친구 초대는 생성 후 확인해 주세요.</p>
        </div>
      )}
    </details>
  );
}
