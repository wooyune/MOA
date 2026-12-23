"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Modal from "@/components/common/Modal";
import { useToast } from "@/components/common/Toast";
import { errorText } from "@/lib/data";
import { range, today, type DateStr } from "@/lib/time";
import DayPicker from "./DayPicker";
import { dayNames, plannedDays, saveDays } from "./dayMap";
import { BottomBar, type PaneProps } from "./RoomParts";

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

  /** 되는 날로 바꾸려는 날 가운데 내 일정이 있는 날 */
  const planned = plannedDays(data, [...changes].filter(([, on]) => on).map(([d]) => d));
  const [ask, setAsk] = useState(false);

  const save = async (list: typeof changes, over: DateStr[]) => {
    setAsk(false);
    setBusy(true);
    try {
      await saveDays(data, me, list, over, { guestSave });
      await reload();
      toast(`${list.size}일을 바꿨어요`);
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
          <Button size="lg" block loading={busy} onClick={() => (!changes.size ? onDone() : planned.length ? setAsk(true) : save(changes, []))}>
            {changes.size ? `${changes.size}일 바꾸기` : "후보로 돌아가기"}
          </Button>
        </div>
      </BottomBar>
      <Modal
        open={ask}
        title="내 일정이 있는 날이에요"
        description={`${dayNames(planned)}에 일정이 있어요. 그래도 이 방에 되는 날로 넣을까요? 내 캘린더는 그대로예요.`}
        actions={[
          { label: "되는 날로 넣기", onClick: () => save(changes, planned) },
          ...(changes.size > planned.length ? [{ label: "일정 있는 날은 빼고 저장", soft: true, onClick: () => save(new Map([...changes].filter(([d]) => !planned.includes(d))), []) }] : []),
        ]}
        onClose={() => setAsk(false)}
      />
    </div>
  );
}
