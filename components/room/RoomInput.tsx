"use client";

import { useMemo, useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import DatePickTitle from "@/components/calendar/DatePickTitle";
import CalendarLayout from "@/components/calendar/CalendarLayout";
import EventEditor, { type EditorTarget } from "@/components/calendar/EventEditor";
import MonthCalendar from "@/components/calendar/MonthCalendar";
import Timetable, { type TBlock } from "@/components/calendar/Timetable";
import TimeRangePicker from "@/components/calendar/TimeRangePicker";
import { isAllDayOk, roomDays, startRangeLabel, startRanges } from "@/lib/room";
import { busyMap, prefillRows, routineSegments, segmentsOn, type SlotMap } from "@/lib/schedule";
import { eventColor } from "@/lib/eventColors";
import { useSession } from "@/lib/session";
import { useIsPC } from "@/lib/useMedia";
import { addDays, dateLabel, DAY, durationLabel, endLabel, hhmm, monthStart, range, shortDate, today, type DateStr } from "@/lib/time";
import { dayNames, forgetDays, plannedDays } from "./dayMap";
import { BottomBar, type PaneProps } from "./RoomParts";
import { myAvailMap, saveMyAvail } from "./useRoomData";

/**
 * 모임방 자세히 보기 (R-03): 되는 날·시간만 보고 고쳐요.
 * 달력 = 되는 날(남색 줄) / 안 되는 날(회색), [되는 시간 고치기]로 여러 날 한 번에. 그날 칸 = 시작 가능(남색) + 내 일정(회색).
 * 고치는 곳은 "되는 시간 정하기" 시트 하나(시간 · 이 날 안 돼요 · 루틴대로). 이 방에만 적용돼요.
 */
export default function RoomInput({ data, me, reload, onDone, guestSave }: PaneProps & { onDone: () => void }) {
  const toast = useToast();
  const pc = useIsPC();
  const { settings } = useSession();
  const { room } = data;
  const t = today();
  const min = room.range_start > t ? room.range_start : t;
  const max = room.range_end;
  const [selected, setSelected] = useState<DateStr>(min <= max ? min : room.range_start);
  const [month, setMonth] = useState(monthStart(min <= max ? min : room.range_start));
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  /** 되는 시간 정하기 시트를 연 날들 */
  const [timeFor, setTimeFor] = useState<DateStr[] | null>(null);
  /** 내 일정과 겹쳐서 넣을지 묻는 중 */
  const [ask, setAsk] = useState<{ dates: DateStr[]; planned: DateStr[]; start: number; end: number } | null>(null);
  /** 되는 시간 고치기(날짜 고르는 중) */
  const [multi, setMulti] = useState(false);
  const [picked, setPicked] = useState<DateStr[]>([]);
  /** 달력에서 직접 누른 날. 같은 날을 한 번 더 누르면 안 되는 날로 바꿔요(처음 열 때 골라 둔 날은 제외) */
  const [tapped, setTapped] = useState<DateStr | null>(null);

  const days = roomDays(room);
  const myMap = useMemo(() => myAvailMap(room, data.avail, me), [room, data.avail, me]);
  /** 빗금을 풀어 "그래도 시작 가능"으로 둔 칸 + "하루 종일 가능"으로 정한 날(0~24시) */
  const okMap = useMemo(() => myAvailMap(room, data.avail, me, "start"), [room, data.avail, me]);
  const myBusy = useMemo(() => busyMap(room.range_start, days, data.myEvents, data.myDayOffs), [room.range_start, days, data.myEvents, data.myDayOffs]);
  /** 내 일정이 있어도 넣기로 한 날: 그날은 내 일정·종일 불가능을 무시 (이 방에서만) */
  const ignores = (d: DateStr) => isAllDayOk(okMap, d);
  const { effective, startOk } = useMemo(() => {
    const m = myMap.clone();
    const k = okMap.clone();
    const b = myBusy.clone();
    for (const d of range(room.range_start, room.range_end)) {
      if (!isAllDayOk(okMap, d)) continue;
      b.set(d, 0, DAY, 0);
      k.set(d, 0, DAY, 0);
    }
    for (let i = 0; i < m.bits.length; i++) if (b.bits[i]) m.bits[i] = 0;
    return { effective: m, startOk: k };
  }, [myMap, okMap, myBusy, room.range_start, room.range_end]);

  const inRange = (d: DateStr) => d >= min && d <= max;
  const play = room.playtime_min;
  const startsOn = (d: DateStr) => startRanges(effective, d, play, startOk);
  const hasAvail = (d: DateStr) => startsOn(d).length > 0;

  /** 지도에 [start,end) 칠하기. on이면 내 일정 칸은 빼고 */
  const paint = (m: SlotMap, date: DateStr, start: number, end: number, on: boolean) => {
    const a = Math.max(0, m.index(date, start));
    const b = Math.min(m.bits.length, m.index(date, 0) + Math.ceil(end / 30));
    for (let i = a; i < b; i++) m.bits[i] = on ? (myBusy.bits[i] ? m.bits[i] : 1) : 0;
  };

  const commit = async (m: SlotMap, kind: "free" | "start" = "free") => {
    try {
      if (guestSave) return await guestSave(m);
      await saveMyAvail(room.id, me, m, kind);
      await reload();
    } catch {
      toast("저장하지 못했어요. 다시 시도해주세요.");
      throw new Error("save failed");
    }
  };

  const segs = segmentsOn(data.myEvents, selected);
  const ignoring = ignores(selected);
  const isOff = data.myDayOffs.includes(selected) && !ignoring;
  const evBlock = (s: (typeof segs)[number]): TBlock => ({
    key: `e-${s.event.id}-${s.occurrence}-${s.start}`,
    start: s.start,
    end: s.end,
    tone: "busy",
    // 홈과 같은 카테고리 색 블록 + 진한 색 줄 (기본은 회색)
    className: s.event.kind === "meeting" ? undefined : `${eventColor(s.event.color).block} text-ink ${eventColor(s.event.color).line}`,
    title: s.event.kind === "meeting" ? (s.event.title ?? "다른 모임") : (s.event.title ?? "내 일정"),
    sub: s.event.kind === "meeting" ? "확정된 모임" : "내 일정 · 눌러서 고치기",
    onClick: s.event.kind === "meeting" ? undefined : () => setEditor({ mode: "edit", event: s.event, occurrence: s.occurrence }),
  });
  /** 시작할 수 있는 시각만 남색으로 (마지막 시작 시각까지). 누르면 되는 시간 바꾸기 */
  const availBlocks = (d: DateStr, click: boolean): TBlock[] =>
    startsOn(d).map((r) => ({
      key: `a-${d}-${r.from}`,
      start: r.from,
      end: Math.min(DAY + 6 * 60, r.to + 30),
      tone: "avail",
      title: startRangeLabel(r),
      sub: `~${endLabel(r.to + play, { short: true })}까지 ${durationLabel(play)}`,
      onClick: click ? () => setTimeFor([d]) : undefined,
    }));

  /** 고른 날들의 되는 시간을 [s, e)로 바꿈(내 일정 칸은 빼고). over에 든 날은 내 일정을 무시하고 그대로 넣음. 직접 푼 칸은 비움 */
  const setDays = async (dates: DateStr[], s: number | null, e: number | null, msg: string, over: DateStr[] = []) => {
    const before = myMap.clone();
    const beforeOk = okMap.clone();
    const m = myMap.clone();
    const k = okMap.clone();
    for (const d of dates) {
      m.set(d, 0, DAY, 0);
      k.set(d, 0, DAY, 0);
      if (s === null || e === null) continue;
      paint(m, d, s, e, true);
      if (!over.includes(d)) continue;
      m.set(d, s, Math.min(e, DAY), 1);
      k.set(d, 0, DAY, 1);
    }
    const kChanged = !guestSave && k.bits.some((b, i) => b !== okMap.bits[i]);
    if (kChanged) await commit(k, "start");
    await commit(m);
    forgetDays(room.id, me, dates);
    toast(msg, {
      label: "되돌리기",
      onClick: async () => {
        if (kChanged) await commit(beforeOk, "start").catch(() => {});
        await commit(before).catch(() => {});
      },
    });
  };
  const routineDays = async (dates: DateStr[]) => {
    const m = myMap.clone();
    const k = okMap.clone();
    for (const d of dates) {
      m.set(d, 0, DAY, 0);
      k.set(d, 0, DAY, 0);
      for (const r of prefillRows(settings?.routine, d, d, play)) m.set(r.date, r.start_min, r.end_min, 1);
    }
    if (k.bits.some((b, i) => b !== okMap.bits[i])) await commit(k, "start");
    await commit(m);
    forgetDays(room.id, me, dates);
    toast(`${dates.length > 1 ? `${dates.length}일을 ` : ""}루틴대로 다시 채웠어요`);
  };

  /** 이 날을 안 되는 날로 (달력 다시 누르기 · 머리의 [이 날 빼기]) */
  const offDay = (d: DateStr) => setDays([d], null, null, `${shortDate(d)} · 안 되는 날로 바꿨어요`).catch(() => {});
  const saveTimes = async (dates: DateStr[], s: number, e: number, over: DateStr[]) => {
    const n = dates.length;
    await setDays(dates, s, e, `${n > 1 ? `${n}일 ` : ""}${s === 0 && e === DAY ? "하루 종일 가능으로" : `${hhmm(s)} ~ ${endLabel(e, { short: true })}로`} 바꿨어요`, over);
    setMulti(false);
    setPicked([]);
  };
  const answer = (over: boolean) => {
    if (!ask) return;
    setAsk(null);
    void saveTimes(ask.dates, ask.start, ask.end, over ? ask.planned : []).catch(() => {});
  };

  const next = addDays(selected, 1);
  const pickedSorted = [...picked].sort();

  const doneBtn = (
    <Button size="lg" block onClick={onDone} className="md:max-w-[360px]">
      후보로 돌아가기
    </Button>
  );
  /** 날짜 고르는 중 아래 줄 */
  const multiBar = (
    <div className="flex w-full flex-col gap-2 md:max-w-[480px]">
      <p className="text-center text-caption font-semibold text-sub">{picked.length ? `${picked.length}일 골랐어요 · 다른 날도 누르면 함께 고쳐요` : "고칠 날을 눌러 골라요"}</p>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => (setMulti(false), setPicked([]))}>
          취소
        </Button>
        <Button block disabled={!picked.length} onClick={() => setTimeFor(pickedSorted)}>
          되는 시간 정하기
        </Button>
      </div>
    </div>
  );

  const calendar = (
    <MonthCalendar
      month={month}
      onMonthChange={setMonth}
      minMonth={monthStart(room.range_start)}
      maxMonth={monthStart(room.range_end)}
      selected={multi ? null : selected}
      onSelect={(d) => {
        if (!inRange(d)) return;
        if (multi) {
          setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));
          return;
        }
        if (d === selected && tapped === d) {
          // 한 번 더 누르면: 되는 날은 바로 빼고(되돌리기 토스트), 안 되는 날은 되는 시간 정하기
          if (hasAvail(d)) void offDay(d);
          else setTimeFor([d]);
          return;
        }
        setTapped(d);
        setSelected(d);
        if (d.slice(0, 7) !== month.slice(0, 7)) setMonth(monthStart(d));
      }}
      showToday={false}
      titleAside={
        <button
          type="button"
          aria-pressed={multi}
          onClick={() => {
            // 보고 있던 날을 골라 둔 채로 시작. 다른 날을 더 누르면 함께 고쳐요
            setPicked(multi ? [] : inRange(selected) ? [selected] : []);
            setMulti((v) => !v);
          }}
          className={`ml-1 flex h-9 items-center gap-1 rounded-full px-3 text-[13px] font-bold ${multi ? "bg-navy text-white" : "bg-sky-light text-ink"}`}
        >
          <Icon name={multi ? "check" : "pen"} size={14} />
          되는 시간 고치기
        </button>
      }
      look={(d) => {
        if (!inRange(d)) return { disabled: true, className: "text-faint" };
        const ok = (!data.myDayOffs.includes(d) || ignores(d)) && hasAvail(d);
        const on = multi && picked.includes(d);
        return {
          // 되는 날은 남색 줄, 안 되는 날은 회색 칸
          className: `${ok ? (d === t ? "bg-lime" : "") : "bg-fill text-gray-text"} ${on ? "shadow-[inset_0_0_0_2px_var(--color-navy)]" : ""}`,
          marks: ok ? <span aria-hidden className="h-[4px] w-4 rounded-full bg-navy" /> : undefined,
          corner: on ? (
            <span className="flex size-4 items-center justify-center rounded-full bg-navy text-white">
              <Icon name="check" size={11} />
            </span>
          ) : undefined,
          label: [ok ? "되는 날" : "안 되는 날", on ? "고름" : null].filter(Boolean).join(", "),
        };
      }}
    />
  );

  const selStarts = startsOn(selected);
  const planSelected = segs.length > 0 || data.myDayOffs.includes(selected);
  const header = (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <DatePickTitle
          value={selected}
          min={min}
          max={max}
          onChange={(d) => {
            setTapped(null);
            setSelected(d);
            setMonth(monthStart(d));
          }}
        />
        <p className="truncate text-caption font-normal text-sub">
          {isOff
            ? "하루 종일 불가능"
            : ignoring && isAllDayOk(myMap, selected)
              ? `하루 종일 가능${planSelected ? " · 이 방에서는 내 일정을 무시해요" : ""}`
            : selStarts.length
              ? `${selStarts.map((r) => (r.from === r.to ? hhmm(r.from) : `${hhmm(r.from)}~${hhmm(r.to)}`)).join(", ")}에 시작할 수 있어요`
              : "이 날은 안 돼요"}
        </p>
      </div>
      {!multi && selStarts.length > 0 && (
        <button
          type="button"
          onClick={() => void offDay(selected)}
          className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-fill px-3 text-[13px] font-bold text-ink"
        >
          이 날 빼기
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );

  return (
    <div className="flex flex-1 flex-col pt-1 md:pt-4">
      <CalendarLayout
        calendar={calendar}
        below={
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption font-normal text-sub">
            <span className="flex items-center gap-1">
              <span className="h-[4px] w-3 rounded-full bg-navy" /> 되는 날
            </span>
            <span className="flex items-center gap-1">
              <span className="size-3 rounded-2xs bg-fill" /> 안 되는 날
            </span>
            <span>{durationLabel(play)} 플레이 기준 · 고친 건 이 방에만 바로 저장돼요</span>
          </p>
        }
        header={header}
        bottom={116}
        coverTab={false}
        pcHeight="calc(100dvh - 200px)"
        footer={pc ? (multi ? multiBar : doneBtn) : undefined}
      >
        <Timetable
          resetKey={selected}
          blocks={isOff ? [] : [...availBlocks(selected, true), ...segs.filter((s) => !ignoring || !myMap.segmentsOn(selected).some((f) => f.start < s.end && f.end > s.start)).map(evBlock)]}
          routine={guestSave ? [] : routineSegments(settings?.routine, selected)}
          dayOff={isOff}
          onEmptyClick={() => setTimeFor([selected])}
          emptyHint="이 날은 시작할 수 있는 시간이 없어요. 눌러서 되는 시간을 정해요"
          nextDay={inRange(next) || next === addDays(max, 1) ? { label: `다음날 ${shortDate(next)}`, blocks: availBlocks(next, false) } : undefined}
        />
      </CalendarLayout>

      {!pc && <BottomBar>{multi ? multiBar : doneBtn}</BottomBar>}

      {timeFor && (
        <DayTimeSheet
          dates={timeFor}
          playtime={play}
          initial={timeFor.length === 1 ? myMap.segmentsOn(timeFor[0])[0] : undefined}
          hasRoutine={!guestSave && !!settings?.routine?.length}
          onClose={() => setTimeFor(null)}
          onSave={async (s, e) => {
            const planned = guestSave ? [] : plannedDays(data, timeFor, s, e);
            if (planned.length) setAsk({ dates: timeFor, planned, start: s, end: e });
            else await saveTimes(timeFor, s, e, []);
          }}
          onOff={async () => {
            const n = timeFor.length;
            await setDays(timeFor, null, null, n > 1 ? `${n}일을 안 되는 날로 바꿨어요` : "이 날은 안 되는 날로 바꿨어요");
            setMulti(false);
            setPicked([]);
          }}
          onRoutine={async () => {
            await routineDays(timeFor);
            setMulti(false);
            setPicked([]);
          }}
        />
      )}

      <Modal
        open={!!ask}
        title="내 일정과 겹쳐요"
        description={ask ? `${dayNames(ask.planned)}에 겹치는 일정이 있어요. 그래도 이 방에 되는 시간으로 넣을까요? 내 캘린더는 그대로예요.` : ""}
        actions={[
          { label: "되는 시간으로 넣기", onClick: () => answer(true) },
          { label: "겹치는 시간은 빼고 저장", soft: true, onClick: () => answer(false) },
        ]}
        onClose={() => setAsk(null)}
      />
      {!guestSave && <EventEditor target={editor} onClose={() => setEditor(null)} onSaved={reload} />}
    </div>
  );
}

/** "19", "22:30" */
const shortH = (m: number) => (m % 60 ? hhmm(m) : hhmm(m).slice(0, 2));

/**
 * 되는 시간 정하기 (한 날 또는 여러 날). 그날의 되는 시간을 통째로 바꿔요.
 * 시작을 고르면 끝은 플레이 시간만큼 따라오고, 아래에 [이 날 안 돼요] · [루틴대로].
 */
function DayTimeSheet({
  dates,
  playtime,
  initial,
  hasRoutine,
  onClose,
  onSave,
  onOff,
  onRoutine,
}: {
  dates: DateStr[];
  playtime: number;
  initial?: { start: number; end: number };
  hasRoutine: boolean;
  onClose: () => void;
  onSave: (start: number, end: number) => Promise<void>;
  onOff: () => Promise<void>;
  onRoutine: () => Promise<void>;
}) {
  const [start, setStart] = useState(initial?.start ?? 20 * 60);
  const [end, setEnd] = useState(initial?.end ?? 20 * 60 + Math.max(playtime, 120));
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      onClose();
    } catch {
      setBusy(false);
    }
  };
  const quick = [
    ...[19, 20, 21, 22].map((h) => ({ label: `${shortH(h * 60)}시부터`, start: h * 60, end: Math.min(h * 60 + Math.max(playtime, 180), DAY + 120) })),
    { label: "하루 종일 가능", start: 0, end: DAY },
  ];
  const lastStart = end - playtime;
  const many = dates.length > 1;
  return (
    <Sheet
      open
      onClose={onClose}
      title="되는 시간 정하기"
      aside={<span className="text-caption font-semibold text-sub">{many ? `${dates.length}일` : dateLabel(dates[0])}</span>}
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button block loading={busy} disabled={end - start < playtime} onClick={() => run(() => onSave(start, end))}>
            {many ? `${dates.length}일에 저장` : "저장"}
          </Button>
        </div>
      }
    >
      {many && <p className="pb-3 text-caption font-normal text-sub">{dates.map((d) => shortDate(d)).join(", ")}</p>}
      <TimeRangePicker
        start={start}
        end={end}
        quick={quick}
        onChange={(s, e) => {
          setStart(s);
          setEnd(e);
        }}
      />
      <p className={`pt-2 text-caption ${end - start < playtime ? "font-semibold text-danger-text" : "font-normal text-sub"}`}>
        {end - start < playtime
          ? `${durationLabel(playtime)} 플레이라 ${durationLabel(playtime)} 이상 골라 주세요`
          : start === 0 && end === DAY
            ? "언제든 시작할 수 있어요 · 내 일정이 있으면 넣기 전에 물어봐요"
            : `${hhmm(start)}~${hhmm(lastStart)} 사이에 시작할 수 있어요 · 내 일정과 겹치면 물어봐요`}
      </p>
      <div className="mt-5 flex gap-2">
        <Button variant="outline" block disabled={busy} onClick={() => run(onOff)}>
          {many ? "모두 안 돼요" : "이 날 안 돼요"}
        </Button>
        {hasRoutine && (
          <Button variant="outline" block disabled={busy} onClick={() => run(onRoutine)}>
            루틴대로
          </Button>
        )}
      </div>
    </Sheet>
  );
}
