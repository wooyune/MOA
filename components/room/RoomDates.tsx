"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import OverlapAsk from "@/components/avail/OverlapAsk";
import { useToast } from "@/components/common/Toast";
import { errorText } from "@/lib/data";
import type { Keep } from "@/lib/avail";
import { range, today, type DateStr } from "@/lib/time";
import DayPicker from "./DayPicker";
import { askList, dayNames, saveDays, setDay } from "./dayMap";
import { BottomBar, type PaneProps } from "./RoomParts";
import { myAvailMap } from "./useRoomData";

/** [시간 포함]을 껐을 때의 R-03: 내가 되는 날 고치기. 바꾼 날만 이 방에 저장, 내 일정이 있는 날을 넣으면 먼저 물음 */
export default function RoomDates({ data, calc, me, reload, guestSave, onDone }: PaneProps & { onDone: () => void }) {
  const { room } = data;
  const toast = useToast();
  const t = today();
  const min = room.range_start > t ? room.range_start : t;
  const mine = calc.maps.get(me);
  const days = min <= room.range_end ? range(min, room.range_end) : [];
  const [before] = useState<DateStr[]>(() => days.filter((d) => mine?.segmentsOn(d).length));
  const [value, setValue] = useState(before);
  const [busy, setBusy] = useState(false);
  const changes = new Map(days.filter((d) => before.includes(d) !== value.includes(d)).map((d) => [d, value.includes(d)]));

  /** 되는 날로 바꾸려는 날과 겹치는 내 일정 */
  const adding = [...changes].filter(([, on]) => on).map(([d]) => d);
  const hits = guestSave ? [] : askList(data, adding);
  const [ask, setAsk] = useState(false);

  const save = async (keep: Keep[] = []) => {
    setAsk(false);
    setBusy(true);
    try {
      if (guestSave) {
        const map = myAvailMap(room, data.avail, me);
        for (const [d, on] of changes) setDay(map, d, on);
        await guestSave(map);
      } else await saveDays(data, me, changes, keep);
      await reload();
      toast(`${changes.size}일을 바꿨어요`);
      onDone();
    } catch (e) {
      toast(errorText(e, "저장하지 못했어요. 다시 시도해주세요."));
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-3 pt-1 md:mx-auto md:w-full md:max-w-2xl md:pt-4">
      <div>
        <h2 className="text-subtitle font-bold">내가 되는 날 · {value.length}일</h2>
        <p className="text-caption font-normal text-sub">되는 날을 눌러 고르고, 다시 누르면 빼요. 내 일정 때문에 안 되는 날은 미리 빠져 있어요.</p>
      </div>
      <DayPicker room={room} value={value} onChange={setValue} />
      <BottomBar>
        <div className="flex w-full gap-2 md:max-w-[420px]">
          {changes.size > 0 && (
            <Button size="lg" variant="ghost" disabled={busy} onClick={onDone}>
              취소
            </Button>
          )}
          <Button size="lg" block loading={busy} onClick={() => (!changes.size ? onDone() : hits.length ? setAsk(true) : save())}>
            {changes.size ? `${changes.size}일 바꾸기` : "후보로 돌아가기"}
          </Button>
        </div>
      </BottomBar>
      {ask && <OverlapAsk scope="room" who={`${dayNames(adding)} · 하루 종일`} list={hits} onSave={(keep) => void save(keep)} onClose={() => setAsk(false)} />}
    </div>
  );
}
