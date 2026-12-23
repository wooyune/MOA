"use client";

import { useMemo, useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import OverlapAsk from "@/components/avail/OverlapAsk";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import DatePickTitle from "@/components/calendar/DatePickTitle";
import CalendarLayout from "@/components/calendar/CalendarLayout";
import EventEditor, { type EditorTarget } from "@/components/calendar/EventEditor";
import MonthCalendar from "@/components/calendar/MonthCalendar";
import Timetable, { type TBlock } from "@/components/calendar/Timetable";
import TimeRangePicker from "@/components/calendar/TimeRangePicker";
import { isAllDayOk, roomDays, startRangeLabel, startRanges } from "@/lib/room";
import { hasRoutine, MODE_NAME, roomMode, type Keep } from "@/lib/avail";
import { restoreRoomDays, saveRoomDays, undoChange } from "@/lib/availApi";
import { errorText } from "@/lib/data";
import { busyMap, routineSegments, segmentsOn, type Occupied } from "@/lib/schedule";
import { eventColor } from "@/lib/eventColors";
import { useSession } from "@/lib/session";
import { useIsPC } from "@/lib/useMedia";
import { addDays, dateLabel, DAY, durationLabel, endLabel, hhmm, monthStart, range, shortDate, today, type DateStr } from "@/lib/time";
import { askList, dayNames, forgetDays } from "./dayMap";
import { BottomBar, type PaneProps } from "./RoomParts";
import { myAvailMap } from "./useRoomData";

/**
 * 모임방 자세히 보기 (R-03): 되는 날·시간만 보고 고쳐요.
 * 달력 = 되는 날(남색 줄) / 안 되는 날(회색), [되는 시간 고치기]로 여러 날 한 번에. 그날 칸 = 시작 가능(남색) + 내 일정(회색).
 * 고치는 곳은 "되는 시간 정하기" 시트 하나(시간 · 이 날 안 돼요 · 홈 기준으로). 이 방에만 적용되고, 고친 날은 홈을 바꿔도 그대로예요.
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
  const [ask, setAsk] = useState<{ dates: DateStr[]; list: Occupied[]; start: number; end: number } | null>(null);
  /** 되는 시간 고치기(날짜 고르는 중) */
  const [multi, setMulti] = useState(false);
  const [picked, setPicked] = useState<DateStr[]>([]);
  /** 달력에서 직접 누른 날. 같은 날을 한 번 더 누르면 안 되는 날로 바꿔요(처음 열 때 골라 둔 날은 제외) */
  const [tapped, setTapped] = useState<DateStr | null>(null);

  const days = roomDays(room);
  const myMap = useMemo(() => myAvailMap(room, data.avail, me), [room, data.avail, me]);
  /** 빗금을 풀어 "그래도 시작 가능"으로 둔 칸 + "하루 종일 가능"으로 정한 날(0~24시) */
  const okMap = useMemo(() => myAvailMap(room, data.avail, me, "start"), [room, data.avail, me]);
  /** 이 방 계산에서 실제로 빠지는 내 시간. 포함하기로 한 일정은 서버가 이미 뺀 목록 */
  const mine = data.busy.find((b) => b.user_id === me);
  const myBusy = useMemo(() => busyMap(room.range_start, days, mine?.events ?? [], data.myDayOffs), [room.range_start, days, mine, data.myDayOffs]);
  const isUnset = (d: DateStr) => !!mine?.unset?.includes(d);
  const mode = roomMode(room);
  const routine = mode === "offline" ? settings?.routine_offline : settings?.routine;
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

  const segs = segmentsOn(data.myEvents, selected);
  const ignoring = ignores(selected);
  const isOff = data.myDayOffs.includes(selected) && !ignoring;
  /** 이 방에서는 빼지 않는 일정 (가능한 시간에 포함했거나 자동 반영이 꺼짐) */
  const included = (s: (typeof segs)[number]) => ignoring || !myBusy.get(myBusy.index(selected, s.start));
  const evBlock = (s: (typeof segs)[number]): TBlock => ({
    key: `e-${s.event.id}-${s.occurrence}-${s.start}`,
    start: s.start,
    end: s.end,
    tone: "busy",
    // 홈과 같은 카테고리 색 블록 + 진한 색 줄 (기본은 회색)
    className: s.event.kind === "meeting" ? undefined : `${eventColor(s.event.color).block} text-ink ${eventColor(s.event.color).line}`,
    title: s.event.kind === "meeting" ? (s.event.title ?? "다른 모임") : (s.event.title ?? "내 일정"),
    sub: s.event.kind === "meeting" ? "확정된 모임" : included(s) ? "이 방에서는 빼지 않아요 · 눌러서 고치기" : "내 일정 · 눌러서 고치기",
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

  /** 고른 날들을 이 방에서만 바꿈. 시간이 없으면 안 되는 날, keep은 가능한 시간에 포함하기로 한 일정 */
  const setDays = async (dates: DateStr[], time: { start: number; end: number } | null, msg: string, keep: Keep[] = []) => {
    try {
      let undo: () => Promise<unknown>;
      if (guestSave) {
        const m = myMap.clone();
        for (const d of dates) {
          m.set(d, 0, DAY, 0);
          if (time) m.set(d, time.start, time.end, 1);
        }
        await guestSave(m);
        undo = () => guestSave(myMap);
      } else {
        const all = time?.start === 0 && time.end === DAY;
        const id = await saveRoomDays(room.id, dates, !time ? "off" : all ? "all" : "time", all ? null : time, keep);
        forgetDays(room.id, me, dates);
        undo = () => undoChange(id);
        await reload();
      }
      toast(msg, {
        label: "되돌리기",
        onClick: async () => {
          await undo().catch((e) => toast(errorText(e, "되돌리지 못했어요. 다시 시도해주세요.")));
          await reload();
        },
      });
    } catch (e) {
      toast(errorText(e));
      throw e;
    }
  };
  const homeDays = async (dates: DateStr[]) => {
    try {
      await restoreRoomDays(room.id, dates);
      forgetDays(room.id, me, dates);
      await reload();
      toast(`${dates.length > 1 ? `${dates.length}일을` : `${shortDate(dates[0])}을`} 홈 기준으로 되돌렸어요`);
    } catch (e) {
      toast(errorText(e, "되돌리지 못했어요. 다시 시도해주세요."));
      throw e;
    }
  };

  /** 이 날을 안 되는 날로 (달력 다시 누르기 · 머리의 [이 날 빼기]) */
  const offDay = (d: DateStr) => setDays([d], null, `${shortDate(d)} · 안 되는 날로 바꿨어요`).catch(() => {});
  const endMulti = () => {
    setMulti(false);
    setPicked([]);
  };
  const saveTimes = async (dates: DateStr[], s: number, e: number, keep: Keep[] = []) => {
    const n = dates.length;
    await setDays(dates, { start: s, end: e }, `${n > 1 ? `${n}일 ` : ""}${s === 0 && e === DAY ? "하루 종일 가능으로" : `${hhmm(s)} ~ ${endLabel(e, { short: true })}로`} 바꿨어요`, keep);
    endMulti();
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
        <Button variant="ghost" onClick={endMulti}>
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
          className: `${ok ? (d === t ? "bg-lime" : "") : isUnset(d) ? "text-sub shadow-[inset_0_0_0_1px_var(--color-border)]" : "bg-fill text-gray-text"} ${on ? "shadow-[inset_0_0_0_2px_var(--color-navy)]" : ""}`,
          marks: ok ? <span aria-hidden className="h-[4px] w-4 rounded-full bg-navy" /> : undefined,
          corner: on ? (
            <span className="flex size-4 items-center justify-center rounded-full bg-navy text-white">
              <Icon name="check" size={11} />
            </span>
          ) : undefined,
          label: [ok ? "되는 날" : isUnset(d) ? "아직 안 정한 날" : "안 되는 날", on ? "고름" : null].filter(Boolean).join(", "),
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
              ? `하루 종일 가능${planSelected ? " · 이 방에서는 내 일정을 빼지 않아요" : ""}`
            : selStarts.length
              ? `${selStarts.map((r) => (r.from === r.to ? hhmm(r.from) : `${hhmm(r.from)}~${hhmm(r.to)}`)).join(", ")}에 시작할 수 있어요`
              : isUnset(selected)
                ? "아직 안 정했어요"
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
            {!!mine?.unset?.some(inRange) && (
              <span className="flex items-center gap-1">
                <span className="size-3 rounded-2xs shadow-[inset_0_0_0_1px_var(--color-border)]" /> 아직 안 정함
              </span>
            )}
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
          blocks={isOff ? [] : [...availBlocks(selected, true), ...segs.filter((s) => !included(s) || !myMap.segmentsOn(selected).some((f) => f.start < s.end && f.end > s.start)).map(evBlock)]}
          routine={guestSave ? [] : routineSegments(routine, selected)}
          dayOff={isOff}
          onEmptyClick={() => setTimeFor([selected])}
          emptyHint={isUnset(selected) ? "아직 안 정한 날이에요. 눌러서 되는 시간을 정해요" : "이 날은 시작할 수 있는 시간이 없어요. 눌러서 되는 시간을 정해요"}
          nextDay={inRange(next) || next === addDays(max, 1) ? { label: `다음날 ${shortDate(next)}`, blocks: availBlocks(next, false) } : undefined}
        />
      </CalendarLayout>

      {!pc && <BottomBar>{multi ? multiBar : doneBtn}</BottomBar>}

      {timeFor && (
        <DayTimeSheet
          dates={timeFor}
          playtime={play}
          initial={timeFor.length === 1 ? myMap.segmentsOn(timeFor[0])[0] : undefined}
          home={!guestSave && hasRoutine(routine) ? MODE_NAME[mode] : null}
          onClose={() => setTimeFor(null)}
          onSave={async (start, end) => {
            const list = guestSave ? [] : askList(data, timeFor, start, end);
            if (list.length) setAsk({ dates: timeFor, list, start, end });
            else await saveTimes(timeFor, start, end);
          }}
          onOff={async () => {
            const n = timeFor.length;
            await setDays(timeFor, null, n > 1 ? `${n}일을 안 되는 날로 바꿨어요` : "이 날은 안 되는 날로 바꿨어요");
            endMulti();
          }}
          onHome={async () => {
            await homeDays(timeFor);
            endMulti();
          }}
        />
      )}

      {ask && (
        <OverlapAsk
          scope="room"
          who={`${dayNames(ask.dates)} · ${ask.start === 0 && ask.end === DAY ? "하루 종일" : `${hhmm(ask.start)} ~ ${endLabel(ask.end, { short: true })}`}`}
          list={ask.list}
          onSave={(keep) => {
            setAsk(null);
            void saveTimes(ask.dates, ask.start, ask.end, keep).catch(() => {});
          }}
          onClose={() => setAsk(null)}
        />
      )}
      {!guestSave && <EventEditor target={editor} onClose={() => setEditor(null)} onSaved={reload} />}
    </div>
  );
}

/** "19", "22:30" */
const shortH = (m: number) => (m % 60 ? hhmm(m) : hhmm(m).slice(0, 2));

/**
 * 되는 시간 정하기 (한 날 또는 여러 날). 그날의 되는 시간을 통째로 바꿔요.
 * 시작을 고르면 끝은 플레이 시간만큼 따라오고, 아래에 [이 날 안 돼요] · [홈 기준으로].
 */
function DayTimeSheet({
  dates,
  playtime,
  initial,
  home,
  onClose,
  onSave,
  onOff,
  onHome,
}: {
  dates: DateStr[];
  playtime: number;
  initial?: { start: number; end: number };
  /** 홈 기준으로 되돌릴 수 있으면 그 방식 이름 */
  home: string | null;
  onClose: () => void;
  onSave: (start: number, end: number) => Promise<void>;
  onOff: () => Promise<void>;
  onHome: () => Promise<void>;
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
        {home && (
          <Button variant="outline" block disabled={busy} onClick={() => run(onHome)}>
            홈 기준으로
          </Button>
        )}
      </div>
    </Sheet>
  );
}
