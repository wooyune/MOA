import Link from "next/link";
import AvatarStack from "@/components/common/AvatarStack";
import Badge from "@/components/common/Badge";
import { isDateOnly, isRegistered, memberName, playLabel, roomComplete, roomTotal, whenLabel } from "@/lib/room";
import type { RoomWithMembers } from "@/lib/rooms";
import { dday } from "@/lib/time";

/** R-01 방 한 줄: 상태 줄 + 방 이름 + 게임·플레이타임 + 응답 막대(협의 중) / 멤버 아바타(확정) */
export default function RoomListItem({ room, me }: { room: RoomWithMembers; me: string }) {
  const members = room.room_members;
  const mine = members.find((m) => m.user_id === me);
  const confirmed = !!room.confirmed_date;
  const isHost = room.host_id === me;
  /** 내가 아직 등록하지 않은 방 */
  const todo = !confirmed && !!mine && !mine.submitted_at;
  const submitted = members.filter(isRegistered).length;
  const keep = !confirmed && room.kept && (isHost || todo);
  const total = roomTotal(room, members.length);
  const allIn = !confirmed && roomComplete(room, members);
  return (
    <Link
      href={`/rooms/${room.id}`}
      className={`flex flex-col gap-1.5 rounded-xl bg-surface px-4 py-3.5 ${todo ? "shadow-[inset_0_0_0_2px_var(--color-navy)]" : "shadow-[0_0_0_1px_var(--color-line)]"}`}
    >
      <div className="flex flex-wrap items-center gap-1.5 text-caption">
        {confirmed ? (
          <>
            <span className="size-2 rounded-full bg-navy" />
            <span className="font-bold text-navy">확정</span>
            <span className="text-sub">
              {whenLabel(room, room.confirmed_date!, room.confirmed_start!, { end: false })}
            </span>
            <span className="ml-auto">
              <Badge tone="dday">{dday(room.confirmed_date!)}</Badge>
            </span>
          </>
        ) : (
          <>
            <span className="size-2 rounded-full shadow-[inset_0_0_0_2px_var(--color-sky)]" />
            <span className="font-bold text-sub">협의 중</span>
            <span className="ml-auto flex flex-wrap gap-1">
              {keep && <Badge tone="keep">2주 유지</Badge>}
              {todo && <Badge tone="todo">{isDateOnly(room) ? "날짜 입력 필요" : "시간 입력 필요"}</Badge>}
              {!todo && members.length > submitted && <Badge tone="talking">{members.length - submitted}명 응답 대기</Badge>}
              {allIn && <Badge tone="talking">후보 보기</Badge>}
            </span>
          </>
        )}
      </div>
      <p className="truncate text-base font-bold">{room.name}</p>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-sub">
            {room.name !== room.game && room.game + " · "}{playLabel(room)}
            {confirmed && ` · ${members.length}명`}
          </p>
          {!confirmed && (
            <div className="mt-1.5 flex items-center gap-2">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-fill">
                <span className="block h-full rounded-full bg-sky" style={{ width: `${(submitted / Math.max(1, total)) * 100}%` }} />
              </span>
              <span className="text-caption text-sub">
                응답 {submitted}/{total}명 · 참여 {members.length}/{total}명
              </span>
            </div>
          )}
        </div>
        {confirmed && (
          <AvatarStack max={3} members={members.map((m) => ({ id: m.user_id, name: memberName(m.profiles), done: !!m.submitted_at, host: m.user_id === room.host_id }))} />
        )}
      </div>
    </Link>
  );
}
