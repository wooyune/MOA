"use client";
import { useRouter } from "next/navigation";
import Button from "@/components/common/Button";
import { nextRoom } from "@/lib/records/roomDraft";
import { isDateOnly, PREF_OPTIONS } from "@/lib/room";
import type { RoomWithMembers } from "@/lib/rooms";

export default function RepeatRoom({ room, me }: { room: RoomWithMembers; me: string }) {
  const router = useRouter();
  const open = () => {
    const ids = room.room_members.filter((m) => m.user_id !== me && !m.guest).map((m) => m.user_id);
    router.push(
      nextRoom(me, ids, room.game, {
        time: !isDateOnly(room),
        mode: room.meet_mode,
        play: room.playtime_min,
        capacity: room.capacity ?? Math.max(2, room.room_members.length),
        pref: PREF_OPTIONS.find((p) => p.start === room.pref_start && p.end === room.pref_end)?.key,
      }),
    );
  };
  return (
    <div className="my-3 space-y-2">
      <Button variant="soft" block onClick={open}>
        같은 멤버로 다음 모임 만들기
      </Button>
      <p className="text-caption text-sub">작품과 시간 설정을 가져와요. 현재 친구만 초대 후보로 선택되고, 게스트는 새 링크로 초대해 주세요.</p>
    </div>
  );
}
