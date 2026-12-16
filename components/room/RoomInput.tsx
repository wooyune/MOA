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
import { busyMap, prefillRows, repeatLabel, routineSegments, routineSummary, segmentsOn, type SlotMap } from "@/lib/schedule";
import { eventColor } from "@/lib/eventColors";
import { useSession } from "@/lib/session";
import { rpc } from "@/lib/supabase/client";
import { useIsPC } from "@/lib/useMedia";
import { addDays, dateLabel, DAY, durationLabel, endLabel, hhmm, monthStart, shortDate, today, type DateStr } from "@/lib/time";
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
  const [review, setReview] = useState(false);
  const [unlock, setUnlock] = useState<{ date: DateStr; start: number; end: number } | null>(null);
  const [noTime, setNoTime] = useState(false);
  const [busy, setBusy] = useState(false);

  const mine = data.room.room_members.find((m) => m.user_id === me)!;
  const days = roomDays(room);
  const myMap = useMemo(() => myAvailMap(room, data.avail, me), [room, data.avail, me]);
  /** 빗금을 풀어 "그래도 시작 가능"으로 둔 칸 */
  const okMap = useMemo(() => myAvailMap(room, data.avail, me, "start"), [room, data.avail, me]);
  const myBusy = useMemo(() => busyMap(room.range_start, days, data.myEvents, data.myDayOffs), [room.range_start, days, data.myEvents, data.myDayOffs]);
  const effective = useMemo(() => {
    const m = myMap.clone();
    for (let i = 0; i < m.bits.length; i++) if (myBusy.bits[i]) m.bits[i] = 0;
    return m;
  }, [myMap, myBusy]);

  const inRange = (d: DateStr) => d >= min && d <= max;
  const play = room.playtime_min;
  const startsOn = (d: DateStr) => startRanges(effective, d, play, okMap);
  const hasAvail = (d: DateStr) => startsOn(d).length > 0;

  /** 지도에 [start,end) 칠하기. on이면 내 일정 칸은 빼고 */
  const paint = (m: SlotMap, date: DateStr, start: number, end: number, on: boolean) => {
    const a = Math.max(0, m.index(date, start));
    const b = Math.min(m.bits.length, m.index(date, 0) + Math.ceil(end / 30));
    for (let i = a; i < b; i++) m.bits[i] = on ? (myBusy.bits[i] ? m.bits[i] : 1) : 0;
  };

  const commit = async (m: SlotMap, kind: "free" | "start" = "free") => {
    try {
      await saveMyAvail(room.id, me, m, kind);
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
      toast("시작 가능 시간을 등록했어요");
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
    // 모임방에서는 회색(안 되는 시간) + 홈에서 고른 색 줄
    className: s.event.kind === "meeting" ? undefined : `bg-fill text-gray-text ${eventColor(s.event.color).line}`,
    title: s.event.kind === "meeting" ? s.event.title ?? "다른 모임" : "불가능",
    sub: s.event.kind === "meeting" ? "확정된 모임" : s.event.title ?? undefined,
    onClick: s.event.kind === "meeting" ? undefined : () => setEditor({ mode: "edit", event: s.event, occurrence: s.occurrence }),
  });
  /**
   * 시간표 블록: 시작할 수 있는 시각만 남색으로 칠하고(마지막 시작 시각까지),
   * 비어 있지만 플레이 시간이 모자라 시작할 수 없는 칸은 빗금 + 이유. 빗금을 누르면 풀 수 있음
   */
  const availBlocks = (d: DateStr, click: boolean): TBlock[] => {
    const starts = startsOn(d);
    const out: TBlock[] = [];
    for (const seg of effective.segmentsOn(d)) {
      let cur = seg.start;
      const hatch = (from: number, to: number) => {
        if (to <= from) return;
        const blocked = seg.end < DAY && myBusy.bits[myBusy.index(d, seg.end)];
        out.push({
          key: `h-${d}-${from}`,
          start: from,
          end: to,
          tone: "short",
          title: blocked ? `플레이 시간 부족 · ${hhmm(seg.end)} 일정과 겹쳐요` : `플레이 시간 부족 · ${durationLabel(play)}을 못 채워요`,
          onClick: click ? () => setUnlock({ date: d, start: from, end: to }) : undefined,
        });
      };
      for (const r of starts.filter((x) => x.from >= seg.start && x.from < seg.end)) {
        hatch(cur, r.from);
        // 마지막으로 시작할 수 있는 칸(30분)까지 칠함. 원래 되는 구간과 직접 푼 구간을 나눠 그림
        const base = effective.index(d, 0);
        const natural = (m: number) => effective.run(base + m / 30, Math.max(1, play / 30));
        for (let a = r.from; a <= r.to; ) {
          const nat = natural(a);
          let z = a;
          while (z + 30 <= r.to && natural(z + 30) === nat) z += 30;
          const part = { from: a, to: z };
          out.push({
            key: `a-${d}-${a}`,
            start: a,
            end: Math.min(seg.end, z + 30),
            tone: "avail",
            className: nat ? undefined : "bg-navy text-white shadow-[inset_4px_0_0_var(--color-lime)]",
            title: nat ? startRangeLabel(part) : `${startRangeLabel(part)} · 직접 품`,
            sub: nat ? `~${endLabel(z + play, { short: true })}까지 플레이` : "플레이 시간이 모자라도 시작",
            onClick: click ? () => setReview(true) : undefined,
          });
          a = z + 30;
        }
        cur = Math.min(seg.end, r.to + 30);
      }
      hatch(cur, seg.end);
    }
    return out;
  };

  const next = addDays(selected, 1);
  const routineText = routineSummary(settings?.routine);
  const prefillNote = mine.submitted_at ? "고친 내용은 바로 저장돼요." : "루틴과 내 일정으로 계산했어요. 맞으면 등록하세요.";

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
          // 시작할 수 있는 시간이 하나도 없는 날은 흐리게
          className: off || !hasAvail(d) ? "bg-fill text-gray-text" : d === t ? "bg-lime" : undefined,
          marks: (
            <span className="flex flex-col items-center gap-[3px]" aria-hidden>
              {hasAvail(d) && <span className="h-[4px] w-4 rounded-full bg-navy" />}
              {ev > 0 && <span className="size-[5px] rounded-full bg-gray-strong" />}
            </span>
          ),
          label: [hasAvail(d) ? "시작 가능 시간 있음" : null, ev ? `내 일정 ${ev}개` : null].filter(Boolean).join(", ") || undefined,
        };
      }}
    />
  );

  const selStarts = startsOn(selected);
  const header = (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-subtitle font-bold">{dateLabel(selected)}</p>
          <p className="truncate text-caption font-normal text-sub">
            {isOff
              ? "하루 종일 불가능"
              : selStarts.length === 1
                ? startRangeLabel(selStarts[0])
                : selStarts.length
                  ? `시작 가능 ${selStarts.length}구간 · 가장 이른 ${hhmm(selStarts[0].from)}`
                  : "시작할 수 있는 시간이 없어요"}
          </p>
        </div>
        <Button size="sm" variant="soft" onClick={() => setReview(true)}>
          <Icon name="pen" size={14} />이 날 다시 보기
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-fill/60 px-3 py-1.5 text-caption font-normal text-sub">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-3.5 rounded-2xs bg-navy" /> 시작 가능
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-3.5 rounded-2xs bg-hatch shadow-[inset_0_0_0_1px_var(--color-border)]" /> 플레이 시간 부족
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-3.5 rounded-2xs bg-fill shadow-[inset_2px_0_0_var(--color-gray-strong)]" /> 내 일정
        </span>
        <span className="w-full text-[11px]">
          이 방({durationLabel(play)} 플레이) 기준 · 루틴 {routineText ?? "없음(하루 종일)"}
        </span>
      </div>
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
                <span className="h-[4px] w-3 rounded-full bg-navy" /> 시작 가능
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
          onEmptyClick={() => setReview(true)}
          emptyHint="이 날은 시작할 수 있는 시간이 없어요"
          nextDay={inRange(next) || next === addDays(max, 1) ? { label: `다음날 ${shortDate(next)}`, blocks: availBlocks(next, false) } : undefined}
        />
      </CalendarLayout>

      {!pc && (
        <BottomBar>
          <p className="truncate text-center text-caption font-normal text-sub">{prefillNote}</p>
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
            toast(avail.mode === "edit" ? "가능 시간을 고쳤어요" : `${dates.length > 1 ? `${dates.length}일에 ` : ""}${hhmm(s)} ~ ${endLabel(e, { short: true })}을 넣었어요`);
          }}
          onDelete={
            avail.mode === "edit"
              ? async () => {
                  const m = myMap.clone();
                  paint(m, avail.date, avail.start, avail.end, false);
                  await commit(m);
                  toast("가능 시간을 지웠어요");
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

      <Sheet
        open={review}
        onClose={() => setReview(false)}
        title={`${dateLabel(selected)} 다시 보기`}
        footer={
          <Button variant="ghost" block onClick={() => setReview(false)}>
            닫기
          </Button>
        }
      >
        <p className="pb-3 text-[13px] leading-normal text-sub">
          여기서 고친 건 <b className="text-ink">이 방에만</b> 적용돼요.
        </p>

        <p className="pb-2 text-[13px] font-semibold">이 날 시간</p>
        <div className="flex flex-col gap-2">
          {myMap.segmentsOn(selected).map((sg) => (
            <button
              key={sg.start}
              type="button"
              onClick={() => {
                setReview(false);
                setAvail({ mode: "edit", date: selected, start: sg.start, end: sg.end });
              }}
              className="flex w-full items-center gap-3 rounded-xl bg-surface px-4 py-3 text-left shadow-[inset_0_0_0_1px_var(--color-line)]"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-body font-bold">
                  가능 시간 {hhmm(sg.start)} ~ {endLabel(sg.end, { short: true })}
                </span>
                <span className="block text-caption font-normal text-sub">내 일정은 빼고 계산해요 · 눌러서 바꾸기</span>
              </span>
              <Icon name="forward" size={16} className="text-sub" />
            </button>
          ))}
          <Button
            variant="soft"
            block
            onClick={() => {
              setReview(false);
              setAvail({ mode: "new", date: selected, start: 20 * 60 });
            }}
          >
            <Icon name="plus" size={16} /> 이 방에서만 가능 시간 추가
          </Button>
        </div>

        <p className="pb-2 pt-5 text-[13px] font-semibold">이 날 전체</p>
        <div className="flex gap-2">
          {myMap.segmentsOn(selected).length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              className="flex-1"
              onClick={async () => {
                const before = myMap.clone();
                const beforeOk = okMap.clone();
                const m = myMap.clone();
                m.set(selected, 0, DAY, 0);
                const k = okMap.clone();
                k.set(selected, 0, DAY, 0);
                setReview(false);
                try {
                  await saveMyAvail(room.id, me, k, "start");
                  await commit(m);
                } catch {
                  return;
                }
                toast("이 날은 이 방에서 안 되는 날로 바꿨어요", {
                  label: "되돌리기",
                  onClick: async () => {
                    await saveMyAvail(room.id, me, beforeOk, "start").catch(() => {});
                    await commit(before).catch(() => {});
                  },
                });
              }}
            >
              안 돼요
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="flex-1"
            onClick={async () => {
              const m = myMap.clone();
              m.set(selected, 0, DAY, 0);
              for (const r of prefillRows(settings?.routine, selected, selected, play)) m.set(r.date, r.start_min, r.end_min, 1);
              setReview(false);
              await commit(m).catch(() => {});
              toast("루틴대로 다시 채웠어요");
            }}
          >
            루틴대로
          </Button>
          {okMap.segmentsOn(selected).length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              className="flex-1"
              onClick={async () => {
                const k = okMap.clone();
                k.set(selected, 0, DAY, 0);
                setReview(false);
                await commit(k, "start").catch(() => {});
                toast("푼 빗금을 다시 잠갔어요");
              }}
            >
              빗금 잠그기
            </Button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setReview(false);
            setMySheet(true);
          }}
          className="mt-4 flex h-11 w-full items-center justify-center gap-1 text-caption font-semibold text-sub underline underline-offset-2"
        >
          내 일정 고치기
        </button>
      </Sheet>

      <Modal
        open={!!unlock}
        title="이 시간에도 시작할 수 있게 할까요?"
        description={
          unlock
            ? `${hhmm(unlock.start)} ~ ${endLabel(unlock.end, { short: true })}에 시작하면 ${durationLabel(play)}을 다 못 채워요. 그래도 괜찮으면 풀어 주세요. 이 방에만 적용돼요.`
            : undefined
        }
        actions={[
          {
            label: "풀기",
            onClick: async () => {
              const u = unlock!;
              setUnlock(null);
              const k = okMap.clone();
              k.set(u.date, u.start, u.end, 1);
              await commit(k, "start").catch(() => {});
              toast("시작 가능으로 풀었어요");
            },
          },
        ]}
        onClose={() => setUnlock(null)}
      />

      <EventEditor target={editor} onClose={() => setEditor(null)} onSaved={reload} />

      <Modal
        open={noTime}
        title="시작할 수 있는 시간이 없어요"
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
