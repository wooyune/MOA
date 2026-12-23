"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Segmented from "@/components/common/Segmented";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import RoutineEditor, { useRoutineState } from "@/components/signup/RoutineEditor";
import { MODE_NAME, otherMode, type Mode } from "@/lib/avail";
import { errorText } from "@/lib/data";
import { groupRoutine, routineByDay, type Routine } from "@/lib/schedule";
import { useSession } from "@/lib/session";

/** 저장해 둔 값과 화면 값을 같은 모양으로 비교 */
const same = (a: Routine | null | undefined, b: Routine) => JSON.stringify(groupRoutine(routineByDay(a ?? []))) === JSON.stringify(b);

/** 평소 시작 가능한 시간 (온라인 · 오프라인 따로). paste = 온라인 설정을 가져온 채로 엶(저장은 직접 눌러야 함) */
export default function BaseSheet({ mode: first, paste = false, onClose, onSaved }: { mode: Mode; paste?: boolean; onClose: () => void; onSaved?: () => void }) {
  const toast = useToast();
  const { settings, patchSettings } = useSession();
  const [mode, setMode] = useState<Mode>(first);
  const online = useRoutineState(settings?.routine);
  const offline = useRoutineState(paste ? settings?.routine : settings?.routine_offline);
  const [busy, setBusy] = useState(false);
  const state = mode === "online" ? online : offline;
  const other = mode === "online" ? offline : online;
  const changed = !same(settings?.routine, online.rules) || !same(settings?.routine_offline, offline.rules);

  const save = async () => {
    setBusy(true);
    try {
      await patchSettings({
        ...(same(settings?.routine, online.rules) ? {} : { routine: online.empty ? null : online.rules }),
        ...(same(settings?.routine_offline, offline.rules) ? {} : { routine_offline: offline.empty ? null : offline.rules }),
      });
      toast("평소 시작 시간을 저장했어요");
      onSaved?.();
      onClose();
    } catch (e) {
      toast(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title="평소 시작 가능한 시간"
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" className="shrink-0" onClick={onClose}>
            취소
          </Button>
          <Button block disabled={!changed} loading={busy} onClick={save}>
            저장
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        <Segmented label="모임 방식" value={mode} onChange={setMode} options={[{ v: "online", label: MODE_NAME.online }, { v: "offline", label: MODE_NAME.offline }]} />
        <p className="text-[13px] leading-normal text-sub">
          {MODE_NAME[mode]} 모임을 <b className="font-semibold text-ink">시작할 수 있는 시간</b>이에요. 19~22시면 22시에 시작하는 모임도 추천받아요. 꼭 정하지 않아도 돼요.
        </p>
        {state.empty && !other.empty && (
          <Button block variant="soft" onClick={() => state.load(other.rules)}>
            {MODE_NAME[otherMode(mode)]} 설정 가져오기
          </Button>
        )}
        <RoutineEditor key={mode} state={state} />
        <p className="text-caption font-normal leading-normal text-sub">홈을 따라가는 모임방에 바로 반영돼요. 날짜별로 직접 정한 날과 이미 낸 응답은 그대로예요.</p>
      </div>
    </Sheet>
  );
}
