"use client";

import { useMemo, useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import CalendarLayout from "@/components/calendar/CalendarLayout";
import EventEditor, { type EditorTarget } from "@/components/calendar/EventEditor";
import MonthCalendar from "@/components/calendar/MonthCalendar";
import Timetable, { type TBlock } from "@/components/calendar/Timetable";
import { computeRoom, roomDays, startRangeLabel, startRanges } from "@/lib/room";
import { busyMap, repeatLabel, routineSegments, routineSummary, segmentsOn, type SlotMap } from "@/lib/schedule";
import { useSession } from "@/lib/session";
import { rpc } from "@/lib/supabase/client";
import { useIsPC } from "@/lib/useMedia";
import { addDays, dateLabel, durationLabel, endLabel, hhmm, rangeLabel, monthStart, shortDate, today, type DateStr } from "@/lib/time";
import AvailEditor, { type AvailTarget } from "./AvailEditor";
import { BottomBar, type PaneProps } from "./RoomParts";
import { myAvailMap, saveMyAvail } from "./useRoomData";

/** R-03 모임방 상세: 시간 입력 */
export default function RoomInput({ data, me, reload, onDone }: PaneProps & { onDone: () => void }) {
  const toast = useToast();
  const pc = useIsPC();
  const { settings } = useSession();
  const { room } = data;
  const t = today();
  const min = room.range_start > t ? room.range_start : t;
  const max = room.range_end;
  const [selected, setSelected] = useState<DateStr>(min <= max ? min : room.range_start);
  const [month, setMonth] = useState(monthStart(min <= max ? min : room.range_start));
  const [avail, setAvail] = useState<AvailTarget | null>(null);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [mySheet, setMySheet] = useState(false);
  const [noTime, setNoTime] = useState(false);
  const [busy, setBusy] = useState(false);

  const mine = data.room.room_members.find((m) => m.user_id === me)!;
  const days = roomDays(room);
  const myMap = useMemo(() => myAvailMap(room, data.avail, me), [room, data.avail, me]);
  const myBusy = useMemo(() => busyMap(room.range_start, days, data.myEvents, data.myDayOffs), [room.range_start, days, data.myEvents, data.myDayOffs]);
  const effective = useMemo(() => {
    const m = myMap.clone();
    for (let i = 0; i < m.bits.length; i++) if (myBusy.bits[i]) m.bits[i] = 0;
    return m;
  }, [myMap, myBusy]);

  const inRange = (d: DateStr) => d >= min && d <= max;
  const hasAvail = (d: DateStr) => effective.segmentsOn(d).length > 0;

  /** 지도에 [start,end) 칠하기. on이면 내 일정 칸은 빼고 */
  const paint = (m: SlotMap, date: DateStr, start: number, end: number, on: boolean) => {
    const a = Math.max(0, m.index(date, start));
    const b = Math.min(m.bits.length, m.index(date, 0) + Math.ceil(end / 30));
    for (let i = a; i < b; i++) m.bits[i] = on ? (myBusy.bits[i] ? m.bits[i] : 1) : 0;
  };

  const commit = async (m: SlotMap) => {
    try {
      await saveMyAvail(room.id, me, m);
      await reload();
    } catch {
      toast("저장하지 못했어요. 다시 시도해주세요.");
      throw new Error("save failed");
    }
  };

  const submit = async (force = false) => {
    if (mine.submitted_at) {
      onDone();
      return;
    }
    let any = false;
    const last = (myMap.index(max, 0) + 48) | 0;
    for (let i = Math.max(0, myMap.index(min, 0)); i < last; i++) if (effective.bits[i]) any = true;
    if (!any && !force) {
      setNoTime(true);
      return;
    }
    setBusy(true);
    try {
      const members = room.room_members.map((m) => (m.user_id === me ? { ...m, submitted_at: new Date().toISOString() } : m));
      const cands = computeRoom(room, members, data.avail, data.busy).candidates.length;
      await rpc("submit_availability", { p_room: room.id, p_candidates: cands });
      toast("가능한 시간을 등록했어요");
      onDone();
      await reload();
    } catch {
      toast("등록하지 못했어요. 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  };

  const segs = segmentsOn(data.myEvents, selected);
  const isOff = data.myDayOffs.includes(selected);
  const evBlock = (s: (typeof segs)[number]): TBlock => ({
    key: `e-${s.event.id}-${s.occurrence}-${s.start}`,
    start: s.start,
    end: s.end,
    tone: "busy",
    title: s.event.kind === "meeting" ? s.event.title ?? "다른 모임" : "불가능",
    sub: s.event.kind === "meeting" ? "확정된 모임" : s.event.title ?? undefined,
    onClick: s.event.kind === "meeting" ? undefined : () => setEditor({ mode: "edit", event: s.event, occurrence: s.occurrence }),
  });
  // 블록은 비어 있는 시간 전체, 글자는 "언제 시작할 수 있는지" (플레이 시간만큼 이어져야 시작 가능)
  const availBlocks = (d: DateStr, click: boolean): TBlock[] => {
    const starts = startRanges(effective, d, room.playtime_min);
    return effective.segmentsOn(d).map((s) => {
      const inSeg = starts.filter((r) => r.from >= s.start && r.from < s.end);
      return {
      key: `a-${d}-${s.start}`,
      start: s.start,
      end: s.end,
      tone: "avail" as const,
      title: inSeg.length ? inSeg.map(startRangeLabel).join(", ") : "가능",
      sub: inSeg.length ? `${rangeLabel(s.start, s.end)} 비어 있음` : `${durationLabel(room.playtime_min)}보다 짧아 시작은 안 돼요`,
      onClick: click ? () => setAvail({ mode: "edit", date: d, start: s.start, end: s.end }) : undefined,
      };
    });
  };

  const next = addDays(selected, 1);
  const routineText = routineSummary(settings?.routine);
  const prefillNote = mine.submitted_at
    ? "고친 시간은 바로 저장돼요."
    : routineText
      ? `루틴(${routineText})으로 미리 채워 뒀어요. 맞으면 바로 등록하세요.`
      : "빈칸을 모두 \"가능\"으로 미리 채워 뒀어요. 안 되는 시간은 내 일정으로 넣어 주세요.";

  const submitBtn = (
    <Button size="lg" block loading={busy} onClick={() => submit()} className="md:max-w-[360px]">
      {mine.submitted_at ? "현황 보기" : "이대로 등록"}
    </Button>
  );

  const calendar = (
    <MonthCalendar
      month={month}
      onMonthChange={setMonth}
      minMonth={monthStart(room.range_start)}
      maxMonth={monthStart(room.range_end)}
      selected={selected}
      onSelect={(d) => {
        if (!inRange(d)) return;
        setSelected(d);
        if (d.slice(0, 7) !== month.slice(0, 7)) setMonth(monthStart(d));
      }}
      showToday={false}
      look={(d) => {
        if (!inRange(d)) return { disabled: true, className: "text-faint" };
        const off = data.myDayOffs.includes(d);
        const ev = segmentsOn(data.myEvents, d).length;
        return {
          className: off ? "bg-fill text-gray-text" : d === t ? "bg-lime" : undefined,
          marks: (
            <span className="flex flex-col items-center gap-[3px]" aria-hidden>
              {hasAvail(d) && <span className="h-[4px] w-4 rounded-full bg-navy" />}
              {ev > 0 && <span className="size-[5px] rounded-full bg-gray-strong" />}
            </span>
          ),
          label: [hasAvail(d) ? "가능한 시간 있음" : null, ev ? `내 일정 ${ev}개` : null].filter(Boolean).join(", ") || undefined,
        };
      }}
    />
  );

  const header = (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <p className="text-subtitle font-bold">{dateLabel(selected)}</p>
        <p className="text-caption font-normal text-sub">{isOff ? "하루 종일 불가능" : hasAvail(selected) ? "가능한 시간 있음" : "가능한 시간 없음"}</p>
      </div>
      <Button size="sm" variant="ghost" onClick={() => setMySheet(true)}>
        <Icon name="pen" size={14} />내 일정 수정
      </Button>
      <Button size="sm" onClick={() => setAvail({ mode: "new", date: selected, start: 20 * 60 })}>
        <Icon name="plus" size={16} className="text-lime" />
        가능한 시간
      </Button>
    </div>
  );

  const personal = segs.filter((s) => s.event.kind === "personal");

  return (
    <div className="flex flex-1 flex-col pt-1 md:pt-4">
      <CalendarLayout
        calendar={calendar}
        below={
          <div className="flex flex-col gap-1.5 text-caption font-normal text-sub">
            <p className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <span className="h-[4px] w-3 rounded-full bg-navy" /> 가능한 시간
              </span>
              <span className="flex items-center gap-1">
                <span className="size-[5px] rounded-full bg-gray-strong" /> 내 일정
              </span>
              <span>흐린 날 · 모임 기간 밖</span>
            </p>
          </div>
        }
        header={header}
        bottom={116}
        coverTab={false}
        pcHeight="calc(100dvh - 200px)"
        footer={
          pc ? (
            <div className="flex flex-col gap-2">
              <p className="text-caption font-normal text-sub">{prefillNote}</p>
              {submitBtn}
            </div>
          ) : undefined
        }
      >
        <Timetable
          resetKey={selected}
          blocks={isOff ? [] : [...availBlocks(selected, true), ...segs.map(evBlock)]}
          routine={routineSegments(settings?.routine, selected)}
          dayOff={isOff}
          onEmptyClick={(m) => setAvail({ mode: "new", date: selected, start: m })}
          emptyHint="빈칸을 눌러 가능한 시간을 넣어 보세요."
          nextDay={inRange(next) || next === addDays(max, 1) ? { label: `다음날 ${shortDate(next)}`, blocks: availBlocks(next, false) } : undefined}
        />
      </CalendarLayout>

      {!pc && (
        <BottomBar>
          <p className="line-clamp-2 text-center text-caption font-normal text-sub">{prefillNote}</p>
          {submitBtn}
        </BottomBar>
      )}

      {avail && (
        <AvailEditor
          target={avail}
          playtime={room.playtime_min}
          min={min}
          max={max}
          onClose={() => setAvail(null)}
          onSave={async (dates, s, e) => {
            const m = myMap.clone();
            if (avail.mode === "edit") paint(m, avail.date, avail.start, avail.end, false);
            for (const d of dates) paint(m, d, s, e, true);
            await commit(m);
            toast(avail.mode === "edit" ? "가능한 시간을 고쳤어요" : `${dates.length > 1 ? `${dates.length}일에 ` : ""}${hhmm(s)} ~ ${endLabel(e, { short: true })}을 넣었어요`);
          }}
          onDelete={
            avail.mode === "edit"
              ? async () => {
                  const m = myMap.clone();
                  paint(m, avail.date, avail.start, avail.end, false);
                  await commit(m);
                  toast("가능한 시간을 지웠어요");
                }
              : undefined
          }
        />
      )}

      <Sheet
        open={mySheet}
        onClose={() => setMySheet(false)}
        title={`${dateLabel(selected)} 내 일정`}
        footer={
          <div className="flex flex-col gap-2">
            <Button
              variant="soft"
              block
              onClick={() => {
                setMySheet(false);
                setEditor({ mode: "new", date: selected, start: 19 * 60, end: 20 * 60, scopeRoomId: room.id });
              }}
            >
              <Icon name="plus" size={16} /> 이 모임에서만 일정 추가
            </Button>
            <Button variant="ghost" block onClick={() => setMySheet(false)}>
              닫기
            </Button>
          </div>
        }
      >
        <p className="pb-3 text-[13px] leading-normal text-sub">내 캘린더에서 들어온 일정이에요. 고치면 내 캘린더에도 반영돼요. 다른 멤버에게는 회색 &quot;불가능&quot;으로만 보여요.</p>
        {personal.length === 0 ? (
          <p className="py-6 text-center text-caption text-sub">이날은 내 일정이 없어요</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {personal.map((s) => (
              <li key={`${s.event.id}-${s.start}`}>
                <button
                  type="button"
                  onClick={() => {
                    setMySheet(false);
                    setEditor({ mode: "edit", event: s.event, occurrence: s.occurrence });
                  }}
                  className="flex w-full items-center gap-3 rounded-xl bg-fill px-4 py-3 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-bold">{s.event.title}</span>
                    <span className="block text-caption font-normal text-sub">
                      {hhmm(s.event.start_min)} ~ {endLabel(s.event.end_min, { short: true })}
                      {s.event.repeat_days?.length ? ` · ${repeatLabel(s.event.repeat_days)}` : ""}
                      {s.event.scope_room_id ? " · 이 모임에서만" : ""}
                    </span>
                  </span>
                  <Icon name="forward" size={16} className="text-sub" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>

      <EventEditor target={editor} onClose={() => setEditor(null)} onSaved={reload} />

      <Modal
        open={noTime}
        title="가능한 시간이 없어요"
        description="이대로 등록하면 모든 날에 안 돼요로 계산돼요."
        cancelLabel="시간 넣기"
        actions={[
          {
            label: "등록",
            onClick: () => {
              setNoTime(false);
              void submit(true);
            },
          },
        ]}
        onClose={() => setNoTime(false)}
      />
    </div>
  );
}
