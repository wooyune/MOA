"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Segmented from "@/components/common/Segmented";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import RoutineEditor, { useRoutineState } from "@/components/signup/RoutineEditor";
import { hasRoutine, MODE_NAME, otherMode, type Mode } from "@/lib/avail";
import { errorText } from "@/lib/data";
import { asActive, groupRoutine, isActive, routineByDay, type Routine } from "@/lib/schedule";
import { useSession } from "@/lib/session";

/** 저장해 둔 값과 화면 값을 같은 모양으로 비교 */
const same = (a: Routine | null | undefined, b: Routine) => JSON.stringify(groupRoutine(routineByDay(a ?? []))) === JSON.stringify(b);

/** 평소 플레이 가능 시간 (온라인 · 오프라인 따로). paste = 온라인 설정을 가져온 채로 엶(저장은 직접 눌러야 함) */
export default function BaseSheet({ mode: first, paste = false, onClose, onSaved }: { mode: Mode; paste?: boolean; onClose: () => void; onSaved?: () => void }) {
  const toast = useToast();
  const { settings, patchSettings } = useSession();
  const [mode, setMode] = useState<Mode>(first);
  const online = useRoutineState(settings?.routine);
  const offline = useRoutineState(paste ? settings?.routine : settings?.routine_offline);
  const [busy, setBusy] = useState(false);
  const state = mode === "online" ? online : offline;
  const other = mode === "online" ? offline : online;
  /** 예전 값을 고치지 않고 평소 플레이 가능 시간으로 쓰겠다고 확인한 방식 */
  const [sure, setSure] = useState<Mode[]>([]);
  /** 다른 방식의 예전 값을 가져온 방식 */
  const [copied, setCopied] = useState<Mode | null>(paste ? "offline" : null);
  const saved = { online: settings?.routine, offline: settings?.routine_offline };
  const old = (m: Mode) => hasRoutine(saved[m]) && !isActive(saved[m]);
  const edited = { online: !same(saved.online, online.rules), offline: !same(saved.offline, offline.rules) };
  const dirty = (m: Mode) => edited[m] || (old(m) && sure.includes(m));
  const changed = dirty("online") || dirty("offline");

  const save = async () => {
    setBusy(true);
    try {
      await patchSettings({
        ...(dirty("online") ? { routine: online.empty ? null : asActive(online.rules) } : {}),
        ...(dirty("offline") ? { routine_offline: offline.empty ? null : asActive(offline.rules) } : {}),
      });
      toast("평소 플레이 가능 시간을 저장했어요");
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
      title="평소 플레이 가능 시간"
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
          {MODE_NAME[mode]} 모임을 <b className="font-semibold text-ink">시작부터 끝까지 할 수 있는 시간</b>이에요. 14시~22시면 8시간 모임은 14시에 시작하는 것만 추천받아요. 꼭 정하지 않아도 돼요.
        </p>
        {old(mode) && !edited[mode] && (
          <div className="flex flex-col gap-2 rounded-xl bg-keep-light px-3.5 py-3">
            <p className="text-[13px] leading-normal">
              지금 값은 예전에 &apos;시작할 수 있는 시간&apos;으로 저장한 거예요. 끝나는 시간까지 맞게 고쳐서 저장해 주세요. 그 전까지는 예전처럼 계산해요.
            </p>
            <Button size="sm" variant="outline" className="self-start" aria-pressed={sure.includes(mode)} onClick={() => setSure(sure.includes(mode) ? sure.filter((m) => m !== mode) : [...sure, mode])}>
              {sure.includes(mode) ? "저장하면 이 시간으로 바뀌어요" : "고칠 것 없이 이 시간이 맞아요"}
            </Button>
          </div>
        )}
        {copied === mode && edited[mode] && old(otherMode(mode)) && (
          <p className="rounded-xl bg-keep-light px-3.5 py-3 text-[13px] leading-normal">{MODE_NAME[otherMode(mode)]}에 &apos;시작할 수 있는 시간&apos;으로 저장해 둔 값을 가져왔어요. 끝나는 시간을 확인해 주세요.</p>
        )}
        {state.empty && !other.empty && (
          <Button block variant="soft" onClick={() => {
              state.load(other.rules);
              setCopied(mode);
            }}>
            {MODE_NAME[otherMode(mode)]} 설정 가져오기
          </Button>
        )}
        <RoutineEditor key={mode} state={state} />
        <p className="text-caption font-normal leading-normal text-sub">홈을 따라가는 모임방에 바로 반영돼요. 날짜별로 직접 정한 날과 이미 낸 응답은 그대로예요.</p>
      </div>
    </Sheet>
  );
}
