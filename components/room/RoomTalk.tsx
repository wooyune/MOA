"use client";

import { useMemo, useState } from "react";
import Modal from "@/components/common/Modal";
import { useToast } from "@/components/common/Toast";
import { errorText } from "@/lib/data";
import { computeRoom, isDateOnly } from "@/lib/room";
import { dayNames, forgetDays, restoreDays, unaskedDays } from "./dayMap";
import RoomDates from "./RoomDates";
import RoomInput from "./RoomInput";
import type { PaneProps } from "./RoomParts";
import RoomStatus from "./RoomStatus";

type Props = PaneProps & { editing: boolean; onEditing: (on: boolean) => void; onInvite?: () => void };

/**
 * 협의 중인 방: 추천 후보(R-04) ↔ 고치기(R-03). [시간 포함]이 켜져 있으면 시간표, 꺼져 있으면 되는 날만 고르기.
 * 방장이 토글을 누르면 방 전체가, 멤버·게스트가 누르면 내 화면만 바뀜.
 */
export default function RoomTalk({ editing, onEditing, onInvite, ...props }: Props) {
  const { data, calc, me, isHost, reload, guestSave } = props;
  const toast = useToast();
  const [want, setWant] = useState<boolean | null>(null);
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const roomDateOnly = isDateOnly(data.room);
  const preview = !isHost && want !== null && want === roomDateOnly;
  const shown = useMemo(() => {
    const as = (use_time: boolean) => {
      const room = { ...data.room, use_time };
      return { data: { ...data, room }, calc: computeRoom(room, room.room_members, data.avail, data.busy) };
    };
    const roomTime = !isDateOnly(data.room);
    const view = preview ? as(!roomTime) : { data, calc };
    // 날짜 창의 시작 시간은 날짜만 볼 때도 시간까지 넣어 계산한 값으로
    return { ...view, timed: isDateOnly(view.data.room) ? (roomTime ? calc : as(true).calc) : view.calc };
  }, [preview, data, calc]);
  const dateOnly = isDateOnly(shown.data.room);

  // 날짜만 볼 때 "일정이 있어도 되는 날"로 바꿨으면, 시간 포함으로 볼 때 유지할지 한 번 물음
  const unasked = dateOnly || guestSave || later || busy ? [] : unaskedDays(data, me);
  const keep = () => {
    forgetDays(data.room.id, me, unasked);
    setLater(true);
    toast("바꾼 날을 그대로 유지해요");
  };
  const restore = async () => {
    setBusy(true);
    try {
      await restoreDays(data, me, unasked);
      await reload();
      toast("내 일정을 다시 반영했어요");
    } catch (e) {
      toast(errorText(e, "저장하지 못했어요. 다시 시도해주세요."));
    } finally {
      setBusy(false);
    }
  };

  const done = () => onEditing(false);
  return (
    <>
      {editing && dateOnly ? (
        <RoomDates {...props} data={shown.data} calc={shown.calc} onDone={done} />
      ) : editing ? (
        <RoomInput {...props} onDone={done} />
      ) : (
        <RoomStatus
          {...props}
          {...shown}
          roomDateOnly={roomDateOnly}
          preview={preview}
          onView={(on) => {
            setWant(on);
            setLater(false);
          }}
          onEdit={() => onEditing(true)}
          onInvite={onInvite}
        />
      )}
      <Modal
        open={unasked.length > 0}
        title="바꾼 날을 그대로 유지할까요?"
        description={`${dayNames(unasked)}은 내 일정을 가능한 시간에 포함해서 되는 날로 바꿨어요. 유지하면 이 방에서는 고른 일정을 빼지 않고 계산해요.`}
        actions={[
          { label: "유지하기", onClick: keep },
          { label: "내 일정 반영하기", soft: true, onClick: restore },
        ]}
        cancelLabel="나중에"
        onClose={() => setLater(true)}
      />
    </>
  );
}
