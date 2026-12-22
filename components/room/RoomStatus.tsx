"use client";

import Alternatives from "./Alternatives";
import { useMemo, useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import MonthCalendar from "@/components/calendar/MonthCalendar";
import { errorText } from "@/lib/data";
import { computeRoom, isDateOnly, prefLabel, startRangeLabel, whenLabel, windowsOn, type Candidate, type DayStat, type RoomCalc } from "@/lib/room";
import { rpc } from "@/lib/supabase/client";
import { dateLabel, DAY, durationLabel, endLabel, hhmm, monthStart, shortDate, today, TIMES, type DateStr } from "@/lib/time";
import { setDay as markDay } from "./dayMap";
import { BottomBar, MinusBadge, type PaneProps } from "./RoomParts";
import { RoomTimeLine, RoomTimeToggle } from "./RoomTimeToggle";
import { myAvailMap, saveMyAvail } from "./useRoomData";
import { SlotMap } from "@/lib/schedule";

type StatusProps = PaneProps & { onEdit: () => void; onInvite?: () => void };

/** 멤버·게스트가 [시간 포함]을 누르면 방 설정은 그대로 두고 내 화면의 추천만 다시 계산 */
export default function RoomStatus(props: StatusProps) {
  const { data, calc, isHost } = props;
  const [want, setWant] = useState<boolean | null>(null);
  const preview = !isHost && want !== null && want === isDateOnly(data.room);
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
  return <StatusPane {...props} {...shown} roomDateOnly={isDateOnly(data.room)} preview={preview} onView={setWant} />;
}

/** 모임방 상세(확정 전): 제출한 시간으로 계산된 추천 후보 + 날짜별 캘린더. 멤버는 안 되는 후보만 [안 돼요] */
function StatusPane(props: StatusProps & { timed: RoomCalc; roomDateOnly: boolean; preview: boolean; onView: (on: boolean) => void }) {
  const { data, calc, me, isHost, reload, onEdit, onInvite, guestSave, timed, roomDateOnly, preview, onView } = props;
  const { room } = data;
  const t = today();
  const [month, setMonth] = useState(monthStart(room.range_start > t ? room.range_start : t <= room.range_end ? t : room.range_start));
  const [day, setDay] = useState<DateStr | null>(null);
  const [confirm, setConfirm] = useState<{ date: DateStr; start: number | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();

  const dateOnly = isDateOnly(room);
  const members = room.room_members;
  const allIn = calc.complete;
  const waitingJoin = calc.total - members.length; // 아직 안 들어온 자리
  const stats = [...calc.stats.values()].filter((s) => s.date >= t);
  const allGray = calc.n > 0 && stats.length > 0 && stats.every((s) => s.status === "low" || s.status === "none");

  const doConfirm = async () => {
    if (!confirm) return;
    // 날짜만 추천받던 방도 시작 시간을 골랐으면 시간 있는 모임으로 확정
    const addTime = roomDateOnly && confirm.start !== null;
    try {
      if (addTime) await rpc("set_room_time", { p_room: room.id, p_use_time: true });
      try {
        await rpc("confirm_room", { p_room: room.id, p_date: confirm.date, p_start: confirm.start ?? 0 });
      } catch (e) {
        if (addTime) await rpc("set_room_time", { p_room: room.id, p_use_time: false }).catch(() => {});
        throw e;
      }
      setConfirm(null);
      setDay(null);
      toast("모임을 확정했어요");
      await reload();
    } catch (e) {
      toast(errorText(e, "확정하지 못했어요. 다시 시도해주세요."));
    }
  };

  /** 이 후보 시간(시작 ~ 플레이 시간)을 이 방에서만 안 되는 시간으로. 되돌리기 가능 */
  const decline = async (c: Candidate) => {
    const key = `${c.date}-${c.start}`;
    setBusy(key);
    const map = myAvailMap(room, data.avail, me);
    const before = new SlotMap(map.base, map.days);
    before.bits.set(map.bits);
    // 날짜만 맞추는 방은 그날을 통째로 뺌 (직접 "돼요"로 고른 표시도)
    const picked = myAvailMap(room, data.avail, me, "start");
    const pickedBefore = dateOnly && picked.segmentsOn(c.date).length ? picked.clone() : null;
    if (dateOnly) markDay(map, c.date, false);
    else map.set(c.date, c.start, c.start + room.playtime_min, 0);
    if (pickedBefore) picked.set(c.date, 0, DAY, 0);
    try {
      if (guestSave) await guestSave(map);
      else {
        await saveMyAvail(room.id, me, map);
        if (pickedBefore) await saveMyAvail(room.id, me, picked, "start");
        await reload();
      }
      toast(`${whenLabel(room, c.date, c.start, { short: true, end: false })}은 안 되는 걸로 바꿨어요`, {
        label: "되돌리기",
        onClick: async () => {
          const undo = async () => {
            if (guestSave) return guestSave(before);
            await saveMyAvail(room.id, me, before);
            if (pickedBefore) await saveMyAvail(room.id, me, pickedBefore, "start");
          };
          await undo().catch(() => toast("되돌리지 못했어요. 다시 시도해주세요."));
          await reload();
        },
      });
    } catch (e) {
      toast(errorText(e, "저장하지 못했어요. 다시 시도해주세요."));
    } finally {
      setBusy(null);
    }
  };

  const pick = (c: Candidate) => (isHost && allIn && !dateOnly ? setConfirm(c) : setDay(c.date));

  const candidates = (
    <section aria-label="추천 후보" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-subtitle font-bold">{allIn ? "추천 후보" : `임시 후보 · 지금 ${calc.n}명 기준`}</h2>
        <RoomTimeToggle room={room} isHost={isHost} reload={reload} onView={onView} />
      </div>
      {!dateOnly && <RoomTimeLine room={room} isHost={isHost} reload={reload} />}
      <p className="text-caption font-normal leading-normal text-sub">
        {preview
          ? "나에게만 이렇게 보여요. 다른 사람 화면은 그대로예요."
          : !allIn
            ? `응답한 사람의 시간만 반영했어요. 모두 제출하면 방장이 확정할 수 있어요.`
            : isHost
              ? `후보를 누르면 ${dateOnly ? "시작 시간을 골라 확정할 수 있어요" : "그 시간으로 확정해요"}. 안 되는 후보는 [안 돼요]를 눌러 주세요.`
              : "안 되는 후보만 [안 돼요]를 눌러 주세요. 확정은 방장이 해요."}
      </p>
      {allIn && !calc.candidates.some(c=>c.status==="all") && <Alternatives {...props} onDay={setDay}/>}
      {calc.candidates.length === 0 ? (
        <p className="rounded-xl bg-fill p-4 text-caption font-normal leading-normal text-gray-text">
          {dateOnly ? "" : `선호 시간대(${prefLabel(room)})에 `}
          {allIn ? "모두" : "지금 응답한 사람이 모두"} 되거나 1명만 안 되는 {dateOnly ? "날이" : "시간이"} 없어요. 아래 캘린더에서 날짜를 눌러 보거나 내 시간을 고쳐 보세요.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {calc.candidates.map((c) => {
            const key = `${c.date}-${c.start}`;
            const mineOk = c.ok.includes(me);
            return (
              <li
                key={key}
                className={`flex items-center gap-2 rounded-xl bg-surface py-2 pl-4 pr-2 ${allIn && c.status === "all" ? "shadow-[inset_0_0_0_1.5px_var(--color-navy)]" : "shadow-[0_0_0_1px_var(--color-line)]"}`}
              >
                <button type="button" onClick={() => pick(c)} className="flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center text-left">
                  <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold min-[370px]:text-body">
                    <span>{dateOnly ? dateLabel(c.date) : shortDate(c.date)}</span>
                    {!dateOnly && (
                      <span className="whitespace-nowrap">
                        {hhmm(c.start)} ~ {endLabel(c.start + room.playtime_min, { short: true })}
                      </span>
                    )}
                    {allIn && (c.status === "all" ? <span className="shrink-0 rounded-full bg-navy px-2 py-0.5 text-[11px] font-extrabold text-white">전원 가능</span> : <MinusBadge />)}
                  </span>
                  <span className="break-all text-caption font-normal text-sub">
                    {c.ok.length}/{calc.total}명 가능
                    {calc.unseen.length > 0 && ` · ${calc.unseen.length}명 미응답`}
                    {waitingJoin > 0 && ` · 빈자리 ${waitingJoin}명`}
                    {c.missing.length > 0 && <span className="block">못 오는 사람 · {c.missing.join(", ")}</span>}
                  </span>
                </button>
                {mineOk ? (
                  <Button size="sm" variant="ghost" loading={busy === key} disabled={!!busy} onClick={() => decline(c)}>
                    안 돼요
                  </Button>
                ) : (
                  <span className="shrink-0 px-2 text-caption font-semibold text-faint">나는 안 됨</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  return (
    <div className="flex flex-1 flex-col gap-4 pt-1 md:pt-4">
      {(!allIn || calc.unseen.length > 0) && (
        <div className="flex flex-col gap-2 rounded-xl bg-surface px-4 py-3 shadow-[0_0_0_1px_var(--color-line)] md:flex-row md:items-center">
          <p className="flex-1 text-sm">
            {!allIn ? (
              <>
                <b>{waitingJoin > 0 ? `아직 ${waitingJoin}자리가 비어 있어요` : `${calc.unseen.length}명의 응답을 기다리고 있어요`}</b>
                <span className="block text-caption font-normal text-sub">응답 {calc.n}/{calc.total}명 · 참여 {members.length}/{calc.total}명</span>
              </>
            ) : null}
            {calc.unseen.length > 0 && (
              <span className={`block text-caption font-normal text-sub ${allIn ? "" : "pt-1"}`}>
                <b className="font-semibold text-ink">미응답 {calc.unseen.length}명</b> · {calc.unseen.join(", ")}
              </span>
            )}
          </p>
          {waitingJoin > 0 && onInvite && (
            <Button size="sm" variant="soft" onClick={onInvite}>
              초대 링크
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-col gap-6 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:gap-6">
        {candidates}
        <section aria-label="날짜별로 보기">
          <h2 className="pb-1 text-subtitle font-bold">날짜별로 보기</h2>
          <MonthCalendar
            size="lg"
            month={month}
            onMonthChange={setMonth}
            minMonth={monthStart(room.range_start)}
            maxMonth={monthStart(room.range_end)}
            showToday={false}
            selected={day}
            onSelect={(d) => {
              if (d < room.range_start || d > room.range_end || d < t) return;
              setDay(d);
            }}
            look={(d) => {
              const s = calc.stats.get(d);
              if (!s || d < t) return { disabled: true, className: "text-faint" };
              return dayLook(s, calc.total, allIn);
            }}
          />
          <Legend complete={allIn} />
          {allGray && (
            <p className="mt-3 rounded-xl bg-fill p-3 text-caption font-normal leading-normal text-gray-text">
              {dateOnly
                ? "함께 되는 날이 아직 부족해요. 내 시간을 늘리거나 최소 인원을 줄여 보세요."
                : `선호 시간대에 플레이타임(${durationLabel(room.playtime_min)})만큼 겹치는 시간이 아직 없어요. 내 시간을 늘리거나 최소 인원을 줄여 보세요.`}
            </p>
          )}
        </section>
      </div>

      <BottomBar>
        <Button size="lg" variant="soft" block onClick={onEdit} className="md:max-w-[320px]">
          <Icon name="pen" size={16} /> 자세히 보기 · 가능 시간 수정
        </Button>
      </BottomBar>

      {day && <DaySheet date={day} {...props} timed={timed} onClose={() => setDay(null)} onConfirm={(start) => setConfirm({ date: day, start })} />}

      <Modal
        open={!!confirm}
        title={confirm ? `${whenLabel({ ...room, use_time: confirm.start !== null }, confirm.date, confirm.start ?? 0)}로 확정할까요?` : ""}
        description={`회원 ${members.filter(m => !m.guest).length}명의 캘린더에 저장하고 알림을 보내요.${members.some(m=>m.guest) ? " 게스트는 링크에서 확인해요." : ""}`}
        actions={[{ label: "확정", onClick: doConfirm }]}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}

function dayLook(s: DayStat, total: number, complete: boolean) {
  if (!complete) {
    const count = `${s.best}/${total}`;
    return {
      className: s.best ? "bg-sky-light text-ink" : "bg-fill text-gray-text",
      marks: s.best ? <span className="text-[10px] font-bold">{count}</span> : undefined,
      label: `임시 · ${count}명 가능`,
    };
  }
  switch (s.status) {
    case "all":
      return { className: "bg-navy text-white", label: "전원 가능" };
    case "minus1":
      return { className: "bg-sky text-ink", corner: <MinusBadge />, label: "1명만 안 됨" };
    case "enough":
      return { className: "bg-sky-light text-ink", marks: <span className="text-[10px] font-bold">{`${s.best}/${s.n}`}</span>, label: `${s.best}/${s.n}명 가능` };
    default:
      return { className: "bg-fill text-gray-text", label: s.best ? `${s.best}명 가능` : "되는 사람 없음" };
  }
}

function Legend({ complete }: { complete: boolean }) {
  if (!complete) return <p className="pt-2 text-caption text-sub">임시 집계 · 가능한 인원 / 모임 총원</p>;
  const items: [string, string][] = [
    ["bg-navy", "전원 가능"],
    ["bg-sky", "1명만 안 됨"],
    ["bg-sky-light", "최소 인원 이상"],
    ["bg-fill", "부족"],
  ];
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 pt-2 text-caption font-normal text-sub">
      {items.map(([c, l]) => (
        <span key={l} className="flex items-center gap-1">
          <span className={`size-3 rounded-xs ${c}`} />
          {l}
        </span>
      ))}
    </p>
  );
}


/** 그날 창. 날짜만 볼 때도 시작할 수 있는 시간(timed)을 보여주고, 방장은 시작 시간을 골라 확정 */
function DaySheet({ date, data, calc, timed, isHost, onClose, onConfirm }: PaneProps & { date: DateStr; timed: RoomCalc; onClose: () => void; onConfirm: (start: number | null) => void }) {
  const { room } = data;
  const dateOnly = isDateOnly(room);
  const [picking, setPicking] = useState(false);
  const [start, setStart] = useState<number | null>(null);
  const s = calc.stats.get(date)!;
  const best = timed.stats.get(date)!;
  const wins = windowsOn(timed, date, room.playtime_min);
  const starts = timed.startsOn(date);
  const t = today();
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  const okAt = (st: number | null) => (st === null ? [] : starts.find((x) => x.start === st)?.ok ?? []);
  const shownStart = start ?? best.start;
  // 날짜만 볼 때는 추천 카드와 같은 기준(그날 되는 사람)
  const byDay = dateOnly && !picking;
  const ok = byDay ? calc.startsOn(date)[0].ok : okAt(shownStart);
  const okNames = ok.map((u) => calc.names.get(u)!);
  const noNames = calc.submitted.filter((u) => !ok.includes(u)).map((u) => calc.names.get(u)!);
  const badge = calc.complete && s.status === "all" ? "전원 가능" : `${calc.complete ? "" : "임시 · "}${s.best}/${calc.total}명 가능`;

  return (
    <Sheet
      open
      onClose={onClose}
      title={picking ? `${dateLabel(date)} 확정` : dateLabel(date)}
      aside={<span className={`rounded-full px-2 py-1 text-caption font-extrabold ${calc.complete && s.status === "all" ? "bg-navy text-white" : "bg-fill text-gray-text"}`}>{badge}</span>}
      footer={
        isHost && calc.complete ? (
          picking ? (
            <div className="flex flex-col gap-2">
              {start !== null && noNames.length > 0 && (
                <p className="rounded-lg bg-fill px-3 py-2 text-caption font-semibold text-danger-text">못 오는 사람: {noNames.join(", ")} · 그래도 확정할 수 있어요</p>
              )}
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setPicking(false)}>
                  뒤로
                </Button>
                <Button block disabled={start === null} onClick={() => start !== null && onConfirm(start)}>
                  {start === null ? "시작 시간을 골라 주세요" : `${hhmm(start)}에 확정하기`}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Button block onClick={() => setPicking(true)}>
                이 날로 확정
              </Button>
              {dateOnly && (
                <Button block variant="ghost" onClick={() => onConfirm(null)}>
                  시간 없이 날짜만 확정
                </Button>
              )}
            </div>
          )
        ) : undefined
      }
    >
      {picking ? (
        <div className="flex flex-col gap-3">
          <p className="text-caption font-normal text-sub">되는 사람이 가장 많은 시간은 굵게, 나머지는 흐리게 보여요.</p>
          <div className="grid grid-cols-4 gap-1.5">
            {TIMES.filter((m) => !(date === t && m < now)).map((m) => {
              const n = okAt(m).length;
              const most = n > 0 && n === best.best;
              const on = start === m;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setStart(m)}
                  className={`h-11 rounded-md text-sm ${on ? "bg-navy font-bold text-white" : most ? "bg-sky-light font-bold" : "bg-fill font-medium text-faint"}`}
                >
                  {hhmm(m)}
                </button>
              );
            })}
          </div>
          {start !== null && (
            <p className="text-body font-bold">
              확정할 시간 {hhmm(start)} ~ {endLabel(start + room.playtime_min, { short: true })}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <section>
            <h3 className="pb-2 text-[13px] font-semibold text-sub">게임을 시작할 수 있는 시간 (플레이 {durationLabel(room.playtime_min)})</h3>
            {wins.length === 0 ? (
              <p className="text-sm text-sub">이날은 플레이타임만큼 겹치는 시간이 없어요.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {wins.map((w) => (
                  <li key={w.start} className="flex items-center justify-between rounded-lg bg-fill px-3 py-2.5">
                    <span className="text-body font-bold">
                      {startRangeLabel({ from: w.start, to: w.end - room.playtime_min })}
                      <span className="ml-1.5 text-caption font-normal text-sub">~{endLabel(w.end, { short: true })}까지 플레이</span>
                    </span>
                    <span className={`text-caption font-bold ${w.ok.length === calc.total ? "text-navy" : "text-sub"}`}>
                      {w.ok.length}/{calc.total}명
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="flex flex-col gap-1.5 text-sm">
            {!byDay && shownStart !== null && <p className="text-caption text-sub">{hhmm(shownStart)} 시작 기준</p>}
            <p>
              <b>되는 사람</b> <span className="text-sub">{okNames.join(", ") || "없음"}</span>
            </p>
            <p>
              <b>안 되는 사람</b> <span className="text-sub">{noNames.join(", ") || "없음"}</span>
            </p>
            {calc.unseen.length > 0 && (
              <p>
                <b>미응답</b> <span className="text-sub">{calc.unseen.join(", ")} ({calc.unseen.length}명, 계산에 안 들어감)</span>
              </p>
            )}
          </section>
        </div>
      )}
    </Sheet>
  );
}
