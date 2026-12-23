"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import { MODE_NAME, modesOf, roomMode, type ModeTarget } from "@/lib/avail";
import { applyHomeDays, undoChange } from "@/lib/availApi";
import { errorText } from "@/lib/data";
import { fetchMyRooms, type RoomWithMembers } from "@/lib/rooms";
import { shortDate, type DateStr } from "@/lib/time";

/** 이미 낸 응답이라 홈을 바꿔도 그대로인 방 중, 이번에 바꾼 날·방식이 걸리는 방 */
export async function keptRooms(me: string, days: DateStr[], target: ModeTarget): Promise<RoomWithMembers[]> {
  const modes = modesOf(target);
  return (await fetchMyRooms()).filter((r) => {
    const m = r.room_members.find((x) => x.user_id === me);
    return !!m?.submitted_at && !m.linked_at && !r.confirmed_date && modes.includes(roomMode(r)) && days.some((d) => d >= r.range_start && d <= r.range_end);
  });
}

/** [골라서 반영]: 고른 방에만 이번 변경을 한 번 반영 */
export default function KeptRoomsSheet({ rooms, days, target, onClose, onDone }: { rooms: RoomWithMembers[]; days: DateStr[]; target: ModeTarget; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const apply = async () => {
    setBusy(true);
    try {
      const id = await applyHomeDays(days, picked);
      toast(`모임방 ${picked.length}곳에 반영했어요`, { label: "되돌리기", onClick: () => void undoChange(id).catch((e) => toast(errorText(e, "되돌리지 못했어요. 다시 시도해주세요."))) });
      onDone();
    } catch (e) {
      toast(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="이미 낸 응답에도 반영하기"
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" className="shrink-0 !px-4" onClick={onClose}>
            그대로 두기
          </Button>
          <Button block className="!px-2" disabled={!picked.length} loading={busy} onClick={apply}>
            {picked.length ? `고른 ${picked.length}곳에 이번 변경만 반영` : "반영할 곳을 골라 주세요"}
          </Button>
        </div>
      }
    >
      <p className="text-[13px] leading-normal text-sub">
        <b className="text-ink">
          {MODE_NAME[target]} · {days.length > 2 ? `${shortDate(days[0])} 외 ${days.length - 1}일` : days.map(shortDate).join(", ")}
        </b>
        <br />
        고른 모임방에 이번 변경만 한 번 반영해요. 직접 고친 날은 그대로 있어요.
      </p>
      <ul className="mt-3 border-t border-line pb-2">
        {rooms.map((r) => {
          const on = picked.includes(r.id);
          return (
            <li key={r.id} className="border-b border-line">
              <button type="button" role="checkbox" aria-checked={on} onClick={() => setPicked(on ? picked.filter((x) => x !== r.id) : [...picked, r.id])} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{r.name}</span>
                  <span className="block text-caption font-normal text-sub">
                    {r.meet_mode ? MODE_NAME[r.meet_mode] : "방식 미정"} · {shortDate(r.range_start)} ~ {shortDate(r.range_end)}
                  </span>
                </span>
                <span className={`flex size-6 shrink-0 items-center justify-center rounded-sm ${on ? "bg-navy text-white" : "bg-surface shadow-[inset_0_0_0_1.5px_var(--color-gray-strong)]"}`}>{on && <Icon name="check" size={16} />}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
