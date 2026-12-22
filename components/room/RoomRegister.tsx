"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import { useToast } from "@/components/common/Toast";
import RoutineEditor, { useRoutineState } from "@/components/signup/RoutineEditor";
import { errorText } from "@/lib/data";
import { isDateOnly, prefLabel } from "@/lib/room";
import { prefillRows, routineSummary } from "@/lib/schedule";
import { DAY, durationLabel, today, type DateStr } from "@/lib/time";
import { useSession } from "@/lib/session";
import { rpc } from "@/lib/supabase/client";
import DayPicker from "./DayPicker";
import { BottomBar, type PaneProps } from "./RoomParts";
import { dayNames, plannedDays, saveDays } from "./dayMap";

export default function RoomRegister({ data, calc, me, reload }: PaneProps) {
  const { room } = data;
  const { settings, patchSettings } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(false);
  const hasRoutine = !!settings?.routine?.length;
  const choice = useRoutineState(null);
  /** 날짜만 맞추는 방에서 루틴이 없을 때 직접 고른 날 */
  const dateOnly = isDateOnly(room);
  const [days, setDays] = useState<DateStr[]>([]);
  const from = room.range_start > today() ? room.range_start : today();
  const slots = dateOnly ? days.map((date) => ({ date, start_min: 0, end_min: DAY })) : choice.empty ? [] : prefillRows(choice.rules, from, room.range_end, room.playtime_min);
  const ready = hasRoutine || slots.length > 0;

  /** 직접 고른 날 가운데 내 일정이 있는 날. 넣기 전에 물음 */
  const planned = dateOnly && !hasRoutine ? plannedDays(data, days) : [];
  const [ask, setAsk] = useState(false);

  const register = async (list = days, over: DateStr[] = []) => {
    if (busy || !ready) return;
    setAsk(false);
    setBusy(true);
    try {
      if (hasRoutine) {
        await rpc("register_room", { p_room: room.id });
      } else {
        await rpc("submit_room_times", { p_room: room.id, p_slots: dateOnly ? slots.filter((s) => list.includes(s.date)) : slots });
        if (over.length) await saveDays(data, me, new Map(list.map((d) => [d, true])), over, { first: true });
      }
      let message = dateOnly ? "되는 날을 제출했어요" : "가능 시간을 제출했어요";
      if (!hasRoutine && !dateOnly && remember) {
        try {
          await patchSettings({ routine: choice.rules });
          message = "가능 시간을 제출하고 기본 루틴으로 저장했어요";
        } catch {
          message = "이 방에 제출했지만 기본 루틴 저장에 실패했어요. 내 정보에서 다시 설정해 주세요.";
        }
      }
      await reload();
      toast(message);
    } catch (e) {
      toast(errorText(e, "가능 시간을 제출하지 못했어요. 다시 시도해 주세요."));
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4 pt-1 md:pt-4">
      <section className="flex flex-col gap-3 rounded-card bg-surface px-5 py-5 shadow-[0_0_0_1px_var(--color-line)]">
        <span className="flex size-11 items-center justify-center rounded-full bg-lime">
          <Icon name="room" size={24} className="text-navy" />
        </span>
        <h2 className="text-title2">{hasRoutine ? `내 루틴으로 ${dateOnly ? "되는 날을" : "가능 시간을"} 제출할까요?` : dateOnly ? "어느 날이 되나요?" : "언제 게임을 시작할 수 있나요?"}</h2>
        <p className="text-sm text-sub">{room.game} · {dateOnly ? "날짜만 맞추는 모임" : `플레이 ${durationLabel(room.playtime_min)} · 선호 시작 ${prefLabel(room)}`}</p>
        <p className="text-sm leading-normal text-sub">
          {dateOnly
            ? hasRoutine
              ? "루틴이 있는 요일을 되는 날로 넣고, 그 시간에 일정이 꽉 찬 날은 빼요. 제출한 뒤 날짜별로 고칠 수 있어요."
              : "되는 날을 모두 골라 주세요. 요일을 누르면 한꺼번에 골라져요."
            : `${hasRoutine ? "내 루틴에서" : "이번 방에서 선택한 시간 중"} 기존 일정과 겹치는 시간은 자동으로 제외해요.`} 다른 멤버에게는 일정 제목이 보이지 않아요.
        </p>
        {hasRoutine ? (
          <p className="rounded-xl bg-sky-light p-3 text-sm font-semibold">{routineSummary(settings?.routine)} 시작</p>
        ) : dateOnly ? (
          <DayPicker room={room} value={days} onChange={setDays} />
        ) : (
          <fieldset disabled={busy} className="min-w-0 space-y-3">
            <RoutineEditor state={choice} />
            {!choice.empty && !ready && <p role="alert" className="text-sm text-danger-text">남은 모임 기간에 해당 요일이 없어요. 다른 요일을 선택해 주세요.</p>}
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-5 accent-navy" />
              앞으로도 이 시간을 기본 루틴으로 사용하기
            </label>
          </fieldset>
        )}
        <p className="text-caption text-sub">응답 {calc.n}/{calc.total}명 · 참여 {room.room_members.length}/{calc.total}명</p>
      </section>
      <BottomBar>
        <Button size="lg" block disabled={!ready} loading={busy} onClick={() => (planned.length ? setAsk(true) : register())} className="md:max-w-[320px]">
          {!dateOnly ? "내 가능 시간 제출" : hasRoutine ? "루틴으로 제출" : days.length ? `${days.length}일 제출` : "되는 날을 골라 주세요"}
        </Button>
      </BottomBar>
      <Modal
        open={ask}
        title="내 일정이 있는 날이에요"
        description={`${dayNames(planned)}에 일정이 있어요. 그래도 이 방에 되는 날로 넣을까요? 내 캘린더는 그대로예요.`}
        actions={[
          { label: "되는 날로 넣기", onClick: () => register(days, planned) },
          ...(days.length > planned.length ? [{ label: "일정 있는 날은 빼고 제출", soft: true, onClick: () => register(days.filter((d) => !planned.includes(d))) }] : []),
        ]}
        onClose={() => setAsk(false)}
      />
    </div>
  );
}
