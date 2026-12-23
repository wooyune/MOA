import Link from "next/link";
import Badge from "@/components/common/Badge";
import { MODE_NAME } from "@/lib/avail";
import { isDateOnly, isRegistered, playLabel, roomComplete, roomTotal, whenLabel } from "@/lib/room";
import type { RoomWithMembers } from "@/lib/rooms";
import { dday } from "@/lib/time";
import { Tag } from "./RoomParts";

/** R-01 방 한 줄: 이름 · 방식과 작품 · 지금 상태(내가 할 일이 있으면 남색). 응답이 필요한 방은 남색 테두리 */
export default function RoomListItem({ room, me }: { room: RoomWithMembers; me: string }) {
  const members = room.room_members;
  const mine = members.find((m) => m.user_id === me);
  const ended = !!room.ended_at;
  const confirmed = !!room.confirmed_date;
  const isHost = room.host_id === me;
  const todo = !confirmed && !ended && !!mine && !mine.submitted_at;
  const submitted = members.filter(isRegistered).length;
  const keep = !confirmed && !ended && room.kept && (isHost || todo);
  const total = roomTotal(room, members.length);
  const allIn = !confirmed && roomComplete(room, members);
  const people = members.length < total ? `참여 ${members.length}/${total}명 · 응답 ${submitted}/${total}명` : `응답 ${submitted}/${total}명`;
  const [state, sub] = confirmed
    ? [whenLabel(room, room.confirmed_date!, room.confirmed_start!, { end: false }), `참여 ${members.length}명`]
    : ended
      ? ["확정하지 않고 끝난 모임", `참여 ${members.length}명`]
      : todo
        ? [isDateOnly(room) ? "내 날짜 응답이 필요해요" : "내 시간 응답이 필요해요", people]
        : allIn
          ? [isHost ? "추천 일정을 보고 확정해 주세요" : "방장이 확정하기를 기다려요", people]
          : [members.length < total ? "참여자를 기다리고 있어요" : "응답을 기다리고 있어요", people];
  return (
    <Link href={`/rooms/${room.id}`} className={`flex h-full min-w-0 flex-col gap-1 rounded-xl bg-surface px-4 py-3.5 ${todo ? "shadow-[inset_0_0_0_2px_var(--color-navy)]" : "shadow-[0_0_0_1px_var(--color-line)]"}`}>
      <span className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-subtitle">{room.name}</span>
        {isHost && !ended && <Tag tone="fill">방장</Tag>}
        {confirmed && !ended && <Tag tone="lime">{dday(room.confirmed_date!)}</Tag>}
      </span>
      <span className="truncate text-[13px] text-sub">{[room.meet_mode && MODE_NAME[room.meet_mode], room.name !== room.game && room.game, playLabel(room)].filter(Boolean).join(" · ")}</span>
      <span className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className={`text-body font-bold ${todo || (allIn && isHost && !ended) ? "text-navy" : ""}`}>{state}</span>
        <span className="text-[13px] text-sub">{sub}</span>
      </span>
      {keep && (
        <span className="mt-0.5">
          <Badge tone="keep">2주 유지</Badge>
        </span>
      )}
    </Link>
  );
}
