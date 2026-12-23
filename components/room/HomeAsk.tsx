"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/common/Modal";
import { MODE_NAME, roomMode } from "@/lib/avail";
import { fetchMyRooms } from "@/lib/rooms";
import type { Draft } from "@/lib/roomDays";
import { shortDate, type DateStr } from "@/lib/time";
import type { RoomRow } from "@/lib/room";

/** 홈을 따르고 있어서 홈 가능일을 바꾸면 응답도 함께 바뀌는 다른 모임 */
async function followers(me: string, room: RoomRow, days: DateStr[]) {
  return (await fetchMyRooms())
    .filter((r) => {
      const m = r.room_members.find((x) => x.user_id === me);
      return r.id !== room.id && !!m?.submitted_at && !!m.linked_at && !r.confirmed_date && !r.ended_at && roomMode(r) === roomMode(room) && days.some((d) => d >= r.range_start && d <= r.range_end);
    })
    .map((r) => r.name);
}

/** 내 응답을 저장할 때: 바꾼 날을 홈 [모임 가능일]에도 넣을지 */
export default function HomeAsk({ room, me, draft, onPick, onClose }: { room: RoomRow; me: string; draft: Draft; onPick: (home: boolean) => void; onClose: () => void }) {
  const [rooms, setRooms] = useState<string[] | "wait" | "fail">("wait");
  const days = Object.keys(draft).sort();
  const key = days.join();
  useEffect(() => {
    let on = true;
    followers(me, room, key.split(",")).then(
      (r) => on && setRooms(r),
      () => on && setRooms("fail"),
    );
    return () => {
      on = false;
    };
  }, [me, room, key]);
  const what = `${days.slice(0, 3).map(shortDate).join(", ")}${days.length > 3 ? ` 외 ${days.length - 3}일` : ""}`;
  const effect =
    rooms === "wait"
      ? "함께 바뀌는 다른 모임이 있는지 확인하고 있어요."
      : rooms === "fail"
        ? "홈 가능일을 따르는 다른 모임의 응답도 함께 바뀔 수 있어요."
        : rooms.length
          ? `홈을 따르는 다른 모임 ${rooms.length}곳(${rooms.slice(0, 3).join(", ")}${rooms.length > 3 ? " 외" : ""})의 응답도 함께 바뀌어요. 그 모임에서 직접 고친 날은 그대로예요.`
          : "함께 바뀌는 다른 모임은 없어요.";
  return (
    <Modal
      open
      title="홈 모임 가능일에도 반영할까요?"
      description={
        <>
          <b className="text-ink">{what}</b>
          <br />
          반영하면 홈의 {MODE_NAME[roomMode(room)]} 가능일이 똑같이 바뀌어요. {effect}
        </>
      }
      actions={[
        { label: "이 모임에만 저장", onClick: () => onPick(false) },
        { label: "홈에도 반영", soft: true, onClick: () => onPick(true) },
      ]}
      onClose={onClose}
    />
  );
}
