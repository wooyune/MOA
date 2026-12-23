"use client";

import { useCallback, useEffect, useState } from "react";
import BaseSheet from "@/components/avail/BaseSheet";
import OverlapAsk from "@/components/avail/OverlapAsk";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Skeleton from "@/components/common/Skeleton";
import { useToast } from "@/components/common/Toast";
import RoutineEditor, { useRoutineState } from "@/components/signup/RoutineEditor";
import { dayInfo, hasHome, hasRoutine, MODE_NAME, roomMode, windowLabel, type HomeAvail, type Keep } from "@/lib/avail";
import { fetchAvail, saveRoomDays } from "@/lib/availApi";
import { errorText } from "@/lib/data";
import { isDateOnly, prefLabel } from "@/lib/room";
import { prefillRows, routineSummary } from "@/lib/schedule";
import { DAY, durationLabel, range, shortDate, today, type DateStr } from "@/lib/time";
import { useSession } from "@/lib/session";
import { rpc } from "@/lib/supabase/client";
import DayPicker from "./DayPicker";
import { BottomBar, type PaneProps } from "./RoomParts";
import { askList, dayNames } from "./dayMap";

/**
 * 처음 응답하기. 방의 방식(온라인·오프라인)으로 정해 둔 홈 값이 있으면 그대로 제출하고,
 * 없거나 원하지 않으면 이번 모임에서만 입력. 다른 방식의 값은 자동으로 넣지 않음.
 */
export default function RoomRegister({ data, calc, reload }: PaneProps) {
  const { room } = data;
  const { settings, patchSettings } = useSession();
  const toast = useToast();
  const mode = roomMode(room);
  const dateOnly = isDateOnly(room);
  const from = room.range_start > today() ? room.range_start : today();
  const [saved, setSaved] = useState<Pick<HomeAvail, "days" | "offs"> | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [direct, setDirect] = useState(false);
  const [remember, setRemember] = useState(false);
  const [base, setBase] = useState<"edit" | "paste" | null>(null);
  const choice = useRoutineState(null);
  /** 날짜만 맞추는 방에서 직접 고른 날 */
  const [days, setDays] = useState<DateStr[]>([]);
  const [ask, setAsk] = useState(false);

  const load = useCallback(
    () =>
      fetchAvail().then(
        (v) => {
          setSaved(v);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const home: HomeAvail | null = saved && settings ? { ...saved, routine: { online: settings.routine, offline: settings.routine_offline }, applyEvents: settings.apply_events } : null;
  const routine = home?.routine[mode];
  const ready = !!home && hasHome(home, mode, from, room.range_end);
  const slots = dateOnly ? days.map((date) => ({ date, start_min: 0, end_min: DAY })) : choice.empty ? [] : prefillRows(choice.rules, from, room.range_end, room.playtime_min);
  /** 직접 고른 날과 겹치는 내 일정. 넣기 전에 물음 */
  const hits = dateOnly ? askList(data, days) : [];

  const run = async (fn: () => Promise<string>) => {
    if (busy) return;
    setAsk(false);
    setBusy(true);
    try {
      const message = await fn();
      await reload();
      toast(message);
    } catch (e) {
      toast(errorText(e, "가능 시간을 제출하지 못했어요. 다시 시도해 주세요."));
      setBusy(false);
    }
  };
  const submitHome = () =>
    run(async () => {
      await rpc("register_room", { p_room: room.id });
      return `${MODE_NAME[mode]} 가능일로 제출했어요`;
    });
  const submitDirect = (keep: Keep[] = []) =>
    run(async () => {
      await rpc("submit_room_times", { p_room: room.id, p_slots: slots });
      // 홈에서 불가능으로 정한 날이나 일정이 있는 날도 여기서 고른 대로
      const own = days.filter((d) => keep.length > 0 || (home && dayInfo(home, [], mode, d).why === "off"));
      if (dateOnly && own.length) await saveRoomDays(room.id, own, "all", null, keep);
      if (dateOnly || !remember) return dateOnly ? "되는 날을 제출했어요" : "가능 시간을 제출했어요";
      try {
        await patchSettings(mode === "offline" ? { routine_offline: choice.rules } : { routine: choice.rules });
        return `제출하고 평소 ${MODE_NAME[mode]} 시작 시간으로 저장했어요`;
      } catch {
        return "이 방에 제출했지만 평소 시작 시간은 저장하지 못했어요. 홈에서 다시 정해 주세요.";
      }
    });

  if (!home)
    return failed ? (
      <div className="flex flex-col items-center gap-2 rounded-xl bg-surface p-5 text-center shadow-[0_0_0_1px_var(--color-line)]">
        <p className="text-body font-bold">모임 가능일을 불러오지 못했어요</p>
        <Button size="sm" variant="soft" onClick={() => void load()}>
          다시 시도
        </Button>
      </div>
    ) : (
      <Skeleton className="h-64 w-full rounded-card" />
    );

  const only = !hasRoutine(routine);
  const span = range(from, room.range_end);
  const own = ready && only ? home.days.filter((d) => d.mode === mode && d.date >= from && d.date <= room.range_end).sort((a, b) => a.date.localeCompare(b.date)) : [];
  const info = `${room.game} · ${room.meet_mode ? `${MODE_NAME[room.meet_mode]} · ` : ""}${dateOnly ? "날짜만 맞추는 모임" : `플레이 ${durationLabel(room.playtime_min)} · 선호 시작 ${prefLabel(room)}`}`;
  const answered = (
    <p className="text-caption text-sub">
      응답 {calc.n}/{calc.total}명 · 참여 {room.room_members.length}/{calc.total}명
    </p>
  );
  const icon = (
    <span className="flex size-11 items-center justify-center rounded-full bg-lime">
      <Icon name="room" size={24} className="text-navy" />
    </span>
  );
  const card = "flex flex-col gap-3 rounded-card bg-surface px-5 py-5 shadow-[0_0_0_1px_var(--color-line)]";

  if (direct)
    return (
      <div className="flex flex-1 flex-col gap-4 pt-1 md:pt-4">
        <section className={card}>
          {icon}
          <h2 className="text-title2">{dateOnly ? "어느 날이 되나요?" : "언제 게임을 시작할 수 있나요?"}</h2>
          <p className="text-sm text-sub">{info}</p>
          <p className="text-sm leading-normal text-sub">
            {dateOnly ? "되는 날을 모두 골라 주세요. 요일을 누르면 한꺼번에 골라져요." : "여기서 고른 시간은 이번 모임에만 쓰여요."} 다른 멤버에게는 일정 제목이 보이지 않아요.
          </p>
          {dateOnly ? (
            <DayPicker room={room} value={days} onChange={setDays} />
          ) : (
            <fieldset disabled={busy} className="min-w-0 space-y-3">
              <RoutineEditor state={choice} />
              {!choice.empty && !slots.length && (
                <p role="alert" className="text-sm text-danger-text">
                  남은 모임 기간에 해당 요일이 없어요. 다른 요일을 선택해 주세요.
                </p>
              )}
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-5 accent-navy" />
                평소 {MODE_NAME[mode]} 시작 시간으로도 저장하기
              </label>
            </fieldset>
          )}
          {answered}
        </section>
        <BottomBar>
          <div className="flex w-full gap-2 md:max-w-[400px]">
            <Button size="lg" variant="ghost" className="shrink-0" disabled={busy} onClick={() => setDirect(false)}>
              뒤로
            </Button>
            <Button size="lg" block disabled={!slots.length} loading={busy} onClick={() => (hits.length ? setAsk(true) : void submitDirect())}>
              {!dateOnly ? "내 가능 시간 제출" : days.length ? `${days.length}일 제출` : "되는 날을 골라 주세요"}
            </Button>
          </div>
        </BottomBar>
        {ask && <OverlapAsk scope="room" who={`${dayNames(days)} · 하루 종일`} list={hits} onSave={(keep) => void submitDirect(keep)} onClose={() => setAsk(false)} />}
      </div>
    );

  return (
    <div className="flex flex-1 flex-col gap-4 pt-1 md:pt-4">
      <section className={card}>
        {icon}
        <h2 className="text-title2">{!ready ? "이 모임에 언제 올 수 있나요?" : only ? `정한 날짜 ${own.length}일로 제출할까요?` : `내 ${MODE_NAME[mode]} 가능일로 제출할까요?`}</h2>
        <p className="text-sm text-sub">{info}</p>
        {!ready ? (
          <>
            <p className="text-sm leading-normal text-sub">
              되는 {dateOnly ? "날짜만" : "날짜와 시간만"} 고르면 돼요.
              {mode === "offline" && hasRoutine(home.routine.online) && " 온라인 시간은 자동으로 넣지 않았어요."}
            </p>
            <Button size="lg" block onClick={() => setDirect(true)}>
              이번 모임에서만 입력하기
            </Button>
            <div className="flex flex-col gap-2 border-t border-line pt-3">
              <p className="text-[13px] text-sub">다음 {MODE_NAME[mode]} 모임에도 쓰려면</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="soft" className="flex-1 whitespace-nowrap !px-2" onClick={() => setBase("edit")}>
                  평소 시간 설정하기
                </Button>
                {mode === "offline" && hasRoutine(home.routine.online) && (
                  <Button variant="soft" className="flex-1 whitespace-nowrap !px-2" onClick={() => setBase("paste")}>
                    온라인 설정 가져오기
                  </Button>
                )}
              </div>
            </div>
          </>
        ) : only ? (
          <>
            <p className="text-sm leading-normal text-sub">평소 {MODE_NAME[mode]} 시간은 없지만, 홈에서 직접 정한 날짜가 있어요.</p>
            <ul className="max-h-60 overflow-y-auto text-sm">
              {own.map((d) => (
                <li key={d.date} className="flex min-h-10 items-center border-t border-line">
                  <b className="flex-1">{shortDate(d.date)}</b>
                  <span className={d.kind === "off" ? "text-gray-text" : ""}>{d.kind === "off" ? "불가능" : `${d.kind === "all" ? "하루 종일" : windowLabel(d.start_min!, d.end_min!)} 가능`}</span>
                </li>
              ))}
              {span.length > own.length && (
                <li className="flex min-h-10 items-center border-t border-line">
                  <b className="flex-1">나머지 {span.length - own.length}일</b>
                  <span className="text-sub">아직 안 정함</span>
                </li>
              )}
            </ul>
            <p className="rounded-xl bg-routine p-3 text-[13px] leading-normal">아직 안 정한 날은 불가능으로 세지 않아요. 다른 멤버에게도 &quot;아직 안 정함&quot;으로 보여요.</p>
          </>
        ) : (
          <>
            <p className="rounded-xl bg-routine p-3 text-sm font-semibold">{routineSummary(routine)} 사이에 시작</p>
            <p className="text-[13px] leading-normal text-sub">
              {home.applyEvents ? "개인 일정과 확정 모임" : "확정 모임"}, {MODE_NAME[mode]} 불가능 날짜는 자동으로 빠져요. 다른 멤버에게는 일정 제목이 보이지 않아요.
            </p>
          </>
        )}
        {ready && (
          <>
            <Button size="lg" block loading={busy} onClick={() => void submitHome()}>
              {only ? `정한 ${own.length}일로 제출하기` : `${MODE_NAME[mode]} 가능일로 제출`}
            </Button>
            <Button size="lg" block variant="outline" disabled={busy} onClick={() => setDirect(true)}>
              이번 모임에서만 입력하기
            </Button>
          </>
        )}
        {answered}
      </section>
      {base && <BaseSheet mode={mode} paste={base === "paste"} onClose={() => setBase(null)} />}
    </div>
  );
}
