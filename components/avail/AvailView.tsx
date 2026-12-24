"use client";

import { useState, type ReactNode } from "react";
import DatePickTitle from "@/components/calendar/DatePickTitle";
import { StatusFlower } from "@/components/calendar/Flower";
import MonthCalendar from "@/components/calendar/MonthCalendar";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import HelpButton from "@/components/help/HelpButton";
import Modal from "@/components/common/Modal";
import Segmented from "@/components/common/Segmented";
import Skeleton from "@/components/common/Skeleton";
import { useToast } from "@/components/common/Toast";
import { PickDaysButton, PickedMark } from "./PickDays";
import {
  countStatus,
  dayInfo,
  freeLabel,
  hasRoutine,
  isMeeting,
  lockOn,
  MODE_NAME,
  modesOf,
  otherMode,
  overlaps,
  STATUS_NAME,
  windowLabel,
  type AvailKind,
  type DayInfo,
  type DayStatus,
  type HomeAvail,
  type Keep,
  type Mode,
  type ModeTarget,
} from "@/lib/avail";
import { setHomeDays, undoChange } from "@/lib/availApi";
import { errorText } from "@/lib/data";
import { eventColor } from "@/lib/eventColors";
import { reportFail } from "@/lib/report";
import type { RoomWithMembers } from "@/lib/rooms";
import { isActive, isNavyMeeting, marksOn, routineByDay, type EventRow, type Occupied } from "@/lib/schedule";
import { useSession } from "@/lib/session";
import { DAY, dateLabel, hhmm, monthStart, shortDate, today, weekday, type DateStr } from "@/lib/time";
import AutoApply from "./AutoApply";
import BaseSheet from "./BaseSheet";
import KeptRoomsSheet, { keptRooms } from "./KeptRooms";
import OverlapAsk from "./OverlapAsk";
import TimeSheet from "./TimeSheet";

type Time = { start: number; end: number };
/** 저장하려는 변경 하나 */
type Change = { days: DateStr[]; target: ModeTarget; kind: AvailKind | "base"; time: Time | null };

const INTRO_KEY = "moa:avail-intro-hidden";
const STATUS_TONE: Record<DayStatus, string> = {
  ok: "bg-lime text-ink",
  part: "bg-sky-light text-ink",
  none: "bg-fill text-gray-text",
  unset: "bg-surface text-sub shadow-[inset_0_0_0_1px_var(--color-border)]",
};
const plain = (d: DateStr) => dateLabel(d).replace(/ \(.\)$/, "");
const daysText = (days: DateStr[]) => (days.length === 1 ? plain(days[0]) : `${days.length}일`);
const KIND_DONE: Record<Change["kind"], string> = { all: "가능으로", time: "시간 지정으로", off: "불가능으로", base: "기본 설정으로" };

/**
 * 홈 [모임 가능일]: 온라인·오프라인마다 그날 되는지. 여기서 정한 값은 홈을 따라가는 모임방에 바로 반영돼요.
 * 하루는 달력 아래(PC는 오른쪽)에서, 여러 날은 [여러 날 선택]으로 고른 뒤 한 번에 적용.
 */
export default function AvailView({
  home,
  events,
  below,
  selected,
  onSelect,
  month,
  onMonth,
  minMonth,
  maxMonth,
  maxDay,
  reload,
  pc,
}: {
  home: HomeAvail | null;
  events: EventRow[] | null;
  /** 불러오지 못했을 때 안내 */
  below?: ReactNode;
  selected: DateStr;
  onSelect: (d: DateStr) => void;
  month: DateStr;
  onMonth: (m: DateStr) => void;
  minMonth: DateStr;
  maxMonth: DateStr;
  maxDay: DateStr;
  reload: () => Promise<void>;
  pc: boolean;
}) {
  const t = today();
  const toast = useToast();
  const { user } = useSession();
  const [mode, setMode] = useState<Mode>("online");
  const [picked, setPicked] = useState<DateStr[] | null>(null);
  const [target, setTarget] = useState<ModeTarget>("online");
  /** 여러 날 선택에서 고른 내용. [적용]을 눌러야 저장 */
  const [stage, setStage] = useState<{ kind: Change["kind"]; time: Time | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [timeFor, setTimeFor] = useState<{ initial: Time } | null>(null);
  const [ask, setAsk] = useState<{ change: Change; list: Occupied[] } | null>(null);
  const [lock, setLock] = useState<EventRow | null>(null);
  const [base, setBase] = useState<{ mode: Mode; paste?: boolean } | null>(null);
  const [kept, setKept] = useState<{ rooms: RoomWithMembers[]; days: DateStr[]; target: ModeTarget } | null>(null);
  const [keptOpen, setKeptOpen] = useState(false);
  const [intro, setIntro] = useState(() => typeof window !== "undefined" && !localStorage.getItem(INTRO_KEY));

  const list = events ?? [];
  const day = selected < t ? t : selected;
  const shownMonth = month < minMonth ? minMonth : month;
  const ready = home && events;
  const shown: Mode = picked ? (target === "offline" ? "offline" : "online") : mode;
  const info = ready ? dayInfo(home, list, mode, day) : null;

  const closeIntro = () => {
    localStorage.setItem(INTRO_KEY, "1");
    setIntro(false);
  };
  const startPicking = () => {
    setPicked([]);
    setTarget(mode);
    setStage(null);
  };
  const stopPicking = () => {
    setPicked(null);
    setStage(null);
  };

  const save = async (c: Change, keep: Keep[] = []) => {
    setAsk(null);
    setBusy(true);
    setKept(null);
    try {
      const id = await setHomeDays(c.days, c.target, c.kind, c.time, keep);
      await reload();
      stopPicking();
      const undo = {
        label: "되돌리기",
        onClick: async () => {
          try {
            await undoChange(id);
            setKept(null);
            await reload();
          } catch (e) {
            reportFail("avail", "save", e);
            toast(errorText(e, "되돌리지 못했어요. 다시 시도해주세요."));
          }
        },
      };
      const meets = c.kind === "all" && c.days.some((d) => overlaps(list, [d], 0, DAY).some(isMeeting));
      toast(c.kind === "base" ? "기본 설정으로 복원했어요" : `${MODE_NAME[c.target]} ${daysText(c.days)} ${KIND_DONE[c.kind]} 바꿨어요${meets ? ". 확정 모임 시간은 빠져요" : ""}`, undo);
      if (user) {
        // 이미 낸 응답은 저절로 바뀌지 않으니, 있으면 골라서 반영할 수 있게 알려 줌
        const rooms = await keptRooms(user.id, c.days, c.target).catch((e) => {
          // 저장은 됐음. 이미 낸 응답이 있는지만 못 알아봄
          reportFail("avail", "load", e);
          return [];
        });
        setKept(rooms.length ? { rooms, days: c.days, target: c.target } : null);
      }
    } catch (e) {
      reportFail("avail", "save", e);
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  /** 저장 전에: 하루 전체를 비워 둔 확정 모임이면 막고, 개인 일정과 겹치면 먼저 물음 */
  const request = (c: Change) => {
    if (busy || !home || !c.days.length) return;
    if (c.kind === "all" || c.kind === "time") {
      const locks = c.days.map((d) => lockOn(list, d));
      if (locks.every(Boolean)) return setLock(locks[0]);
      const hits = home.applyEvents ? overlaps(list, c.days, c.time?.start ?? 0, c.time?.end ?? DAY) : [];
      if (hits.some((o) => !isMeeting(o))) return setAsk({ change: c, list: hits });
    }
    void save(c);
  };

  const openTime = (from: DayInfo | null) => {
    if (!picked && lockOn(list, day)) return setLock(lockOn(list, day));
    const now = from?.set === "time" && from.start !== null && from.end !== null ? { start: from.start, end: from.end } : null;
    setTimeFor({ initial: now ?? stage?.time ?? { start: 19 * 60, end: 23 * 60 } });
  };

  const needBase = home && !hasRoutine(home.routine[mode]);
  const canPaste = mode === "offline" && home && hasRoutine(home.routine.online);

  const modePicker = picked ? (
    <Segmented<ModeTarget>
      mark
      label="적용할 모임"
      value={target}
      onChange={setTarget}
      options={[
        { v: "online", label: "온라인" },
        { v: "offline", label: "오프라인" },
        { v: "both", label: "둘 다" },
      ]}
    />
  ) : (
    <Segmented<Mode>
      mark
      label="모임 방식"
      value={mode}
      onChange={(m) => {
        setMode(m);
        setKept(null);
      }}
      options={[
        { v: "online", label: "온라인" },
        { v: "offline", label: "오프라인" },
      ]}
    />
  );

  /** 탭 바로 아래 첫 줄: 어느 방식을 보고 있는지 + 여러 날 선택 */
  const modeRow = (
    <div className="flex min-h-11 items-center gap-2 md:gap-3">
      {modePicker}
      {picked ? target === "both" && <span className="text-caption font-normal text-sub">달력은 온라인 기준</span> : (
        <div className="ml-auto flex items-center md:ml-0">
          <PickDaysButton onClick={startPicking} disabled={!ready} className="flex" />
          <HelpButton id="days" label="여러 날 도움말" compact />
        </div>
      )}
    </div>
  );

  const calendar = (
    <div className="flex flex-col gap-2">
      <MonthCalendar
        month={shownMonth}
        onMonthChange={(m) => {
          onMonth(m);
          if (!picked) onSelect(m === monthStart(t) ? t : m);
        }}
        minMonth={minMonth}
        maxMonth={maxMonth}
        selected={picked ? null : day}
        onToday={() => {
          onMonth(monthStart(t));
          if (!picked) onSelect(t);
        }}
        onSelect={(d) => {
          if (d > maxDay) return;
          if (picked) {
            if (!busy) setPicked(picked.includes(d) ? picked.filter((x) => x !== d) : [...picked, d].sort());
            return;
          }
          onSelect(d);
          setKept(null);
          if (d.slice(0, 7) !== shownMonth.slice(0, 7)) onMonth(monthStart(d));
        }}
        look={(d) => {
          if (!ready) return { flower: { colors: [] } };
          if (d < t) return { flower: { colors: [] }, disabled: true, label: "지난 날" };
          const status = dayInfo(home, list, shown, d).status;
          const meet = marksOn(list, d).some((e) => e.kind === "meeting");
          return {
            flower: { colors: [], status },
            label: [`${MODE_NAME[shown]} ${STATUS_NAME[status]}`, meet ? "확정 모임 있음" : null].filter(Boolean).join(", "),
            marks: meet ? <MeetingMark /> : undefined,
            corner: picked?.includes(d) ? <PickedMark /> : undefined,
            picked: picked ? picked.includes(d) : undefined,
          };
        }}
      />
      <Legend />
    </div>
  );

  // 안내는 한 장만. 평소 시간이 없으면 그 안내, 있으면 첫 안내(닫은 적 없을 때). 불러오는 중·실패는 "없음"이 아니라 아무것도 안 보임
  const notice =
    !ready || picked ? null : needBase ? (
      <section aria-label="평소 플레이 가능 시간 안내" className="flex flex-col gap-3 rounded-xl bg-surface p-4 shadow-[0_0_0_1px_var(--color-line)]">
        <div>
          <p className="text-sm font-bold">평소 {MODE_NAME[mode]} 플레이 가능 시간을 정해 보세요</p>
          <p className="mt-0.5 text-[13px] leading-normal text-sub">필요한 날짜만 직접 골라도 돼요. 정하기 전에는 모임에 자동으로 제출하지 않아요.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button className="flex-auto !px-3" onClick={() => setBase({ mode })}>
            시간 설정하기
          </Button>
          {canPaste && (
            <Button variant="soft" className="flex-auto !px-3" onClick={() => setBase({ mode, paste: true })}>
              온라인 설정 가져오기
            </Button>
          )}
        </div>
      </section>
    ) : intro ? (
      <div className="relative rounded-xl bg-routine py-3 pl-4 pr-11">
        <p className="text-sm font-bold">모임 가능일을 관리해 보세요</p>
        <p className="mt-0.5 text-[13px] leading-normal text-sub">온라인과 오프라인 모임에 쓸 날짜를 따로 정해요. 안 되는 날만 골라도 괜찮아요.</p>
        <button type="button" aria-label="안내 닫기" onClick={closeIntro} className="absolute right-0 top-0 flex size-11 items-center justify-center text-sub">
          <Icon name="close" size={18} />
        </button>
      </div>
    ) : null;

  const side = !ready ? (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-14 w-full" />
    </div>
  ) : picked ? (
    <PickBar
      home={home}
      events={list}
      days={picked}
      target={target}
      stage={stage}
      busy={busy}
      onDays={setPicked}
      onStage={setStage}
      onTime={() => openTime(null)}
      onCancel={stopPicking}
      onApply={() => stage && request({ days: picked, target, ...stage })}
    />
  ) : (
    info && (
      <DaySection
        key={day}
        title={
          <DatePickTitle
            value={day}
            min={t}
            max={maxDay}
            onChange={(d) => {
              onSelect(d);
              onMonth(monthStart(d));
              setKept(null);
            }}
          />
        }
        home={home}
        events={list}
        mode={mode}
        date={day}
        info={info}
        busy={busy}
        open={pc}
        onSet={(kind) => request({ days: [day], target: mode, kind, time: null })}
        onTime={() => openTime(info)}
        onBase={() => setBase({ mode })}
        kept={
          kept && (
            <div role="status" className="flex items-center gap-2 rounded-xl bg-routine py-0.5 pl-3.5 pr-1 text-[13px] font-semibold">
              <span className="min-w-0 flex-1">이미 낸 응답 {kept.rooms.length}곳은 그대로예요</span>
              <button type="button" onClick={() => setKeptOpen(true)} className="h-11 shrink-0 px-2.5 font-bold text-navy">
                골라서 반영
              </button>
            </div>
          )
        }
      />
    )
  );

  return (
    <>
      <div className="flex flex-col gap-3">
        {modeRow}
        {below}
        {notice}
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)] md:gap-6">
          <div className="min-w-0">{calendar}</div>
          <section aria-label={picked ? "여러 날 한 번에 바꾸기" : "그날 가능 시간"} className="min-w-0 self-start rounded-card md:bg-surface md:p-5 md:shadow-[0_0_0_1px_var(--color-line)]">
            {side}
          </section>
        </div>
      </div>
      {timeFor && (
        <TimeSheet
          who={`${MODE_NAME[picked ? target : mode]} · ${picked ? `고른 ${picked.length}일` : dateLabel(day)}`}
          initial={timeFor.initial}
          saveLabel={picked ? "이 시간으로 정하기" : "저장"}
          onClose={() => setTimeFor(null)}
          onSave={(time) => {
            setTimeFor(null);
            if (picked) setStage({ kind: "time", time });
            else request({ days: [day], target: mode, kind: "time", time });
          }}
        />
      )}
      {ask && (
        <OverlapAsk
          who={`${MODE_NAME[ask.change.target]} 모임 · ${daysText(ask.change.days)} · ${ask.change.time ? windowLabel(ask.change.time.start, ask.change.time.end) : "하루 종일"}`}
          list={ask.list}
          onSave={(keep) => void save(ask.change, keep)}
          onClose={() => setAsk(null)}
        />
      )}
      <Modal
        open={!!lock}
        title="확정 모임이 있는 날이에요"
        description={
          <>
            <b className="text-ink">{lock?.title}</b>
            <br />
            시간을 아직 정하지 않아서 하루 전체를 비워 뒀어요. 모임방에서 시간을 정하면 나머지 시간을 쓸 수 있어요.
          </>
        }
        actions={[]}
        cancelLabel="닫기"
        onClose={() => setLock(null)}
      />
      {base && <BaseSheet mode={base.mode} paste={base.paste} onClose={() => setBase(null)} onSaved={() => void reload()} />}
      {kept && keptOpen && (
        <KeptRoomsSheet
          {...kept}
          onClose={() => setKeptOpen(false)}
          onDone={() => {
            setKeptOpen(false);
            setKept(null);
          }}
        />
      )}
    </>
  );
}

/** 확정 모임이 있는 날: 꽃 오른쪽 아래 작은 남색 동그라미 */
export function MeetingMark({ inline }: { inline?: boolean }) {
  return (
    <span className={`flex size-4 items-center justify-center rounded-full bg-navy text-lime ${inline ? "" : "absolute left-[calc(50%+7px)] top-[calc(50%+4px)] shadow-[0_0_0_2px_var(--color-cream)]"}`}>
      <Icon name="room" size={11} />
    </span>
  );
}

function Legend() {
  return (
    <ul aria-label="달력 표시" className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-caption text-sub">
      {(["ok", "part", "none", "unset"] as const).map((s) => (
        <li key={s} className="flex items-center gap-1">
          <span className="relative size-4">
            <StatusFlower status={s} size={18} />
          </span>
          {STATUS_NAME[s]}
        </li>
      ))}
      <li className="flex items-center gap-1">
        <MeetingMark inline />
        확정 모임
      </li>
    </ul>
  );
}

/** 가능 / 시간 지정 / 불가능 버튼 */
export function KindButton({ label, sub, on, disabled, onClick, name }: { label: string; sub: string; on: boolean; disabled?: boolean; onClick: () => void; name?: string }) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-[52px] min-w-0 flex-1 flex-col items-center justify-center rounded-lg px-0.5 text-sm font-bold leading-tight disabled:opacity-60 ${on ? "bg-navy text-white" : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-border)]"}`}
    >
      {label}
      <span className={`max-w-full truncate text-caption font-medium ${on ? "text-white/80" : "text-sub"}`}>{sub}</span>
    </button>
  );
}

const hint = (info: DayInfo, mode: Mode) =>
  info.why === "off"
    ? "직접 불가능으로 정했어요. 등록한 일정은 그대로 있어요."
    : info.why === "week"
      ? `평소 ${MODE_NAME[mode]} 모임이 어려운 요일이에요.`
      : info.why === "unset"
        ? "평소 플레이 가능 시간을 정하거나 이날만 바꿀 수 있어요."
        : info.why === "full"
          ? "일정이 있어서 비는 시간이 없어요."
          : info.why === "lock"
            ? "시간 미정인 확정 모임이 있어서 하루 전체를 비워 뒀어요."
            : "실제 시작 시간은 모임방의 플레이타임에 따라 달라져요.";

/** 하루: 상태 → 비어 있는 시간 → 버튼 → 겹치는 일정 → 다른 방식 → 평소 시간 → 자동 반영 */
function DaySection({
  title,
  home,
  events,
  mode,
  date,
  info,
  busy,
  open,
  kept,
  onSet,
  onTime,
  onBase,
}: {
  title: ReactNode;
  home: HomeAvail;
  events: EventRow[];
  mode: Mode;
  date: DateStr;
  info: DayInfo;
  busy: boolean;
  /** 겹치는 일정을 펼친 채로 (PC) */
  open: boolean;
  kept: ReactNode;
  onSet: (kind: AvailKind | "base") => void;
  onTime: () => void;
  onBase: () => void;
}) {
  const [more, setMore] = useState(open);
  const other = otherMode(mode);
  const o = dayInfo(home, events, other, date);
  const hits = [...info.cut, ...info.skip].sort((a, b) => a.from - b.from);
  const usual = hasRoutine(home.routine[mode]) ? routineByDay(home.routine[mode]!)[weekday(date)] : null;
  const otherText = o.set === "off" ? "불가능으로 설정되어 있어요" : o.status === "unset" ? "아직 정하지 않았어요" : o.status === "none" ? "이날 불가능이에요" : `${freeLabel(o)} ${o.startOnly ? "시작할 수 있어요" : "가능해요"}`;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        {title}
        <span className={`shrink-0 rounded-full px-3 py-1 text-[13px] font-bold ${STATUS_TONE[info.status]}`}>{STATUS_NAME[info.status]}</span>
      </div>
      <div className="-mt-1">
        {info.free.length > 0 && (
          <p className="text-body font-bold">
            {freeLabel(info)} {info.startOnly ? "시작 가능" : "가능"}
          </p>
        )}
        <p className="text-[13px] leading-normal text-sub">{hint(info, mode)}</p>
      </div>
      <div role="group" aria-label={`${MODE_NAME[mode]} 이날 바꾸기`} className="flex gap-2">
        <KindButton label="가능" sub="하루 종일" on={info.set === "all"} disabled={busy} onClick={() => onSet("all")} />
        <KindButton label="시간 지정" sub={info.set === "time" ? windowLabel(info.start!, info.end!).replace("다음 날 ", "+") : "시작~종료"} on={info.set === "time"} disabled={busy} onClick={onTime} />
        <KindButton label="불가능" sub="하루 전체" on={info.set === "off"} disabled={busy} onClick={() => onSet("off")} />
      </div>
      {info.set && (
        <p className="-my-1 flex min-h-11 items-center justify-between gap-2 text-[13px] text-sub">
          직접 설정한 날짜예요
          <button type="button" disabled={busy} onClick={() => onSet("base")} className="h-11 shrink-0 font-bold text-navy">
            기본 설정으로 복원
          </button>
        </p>
      )}
      {kept}
      {hits.length > 0 && (
        <div className="rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex min-h-11 w-full items-center gap-2 px-3.5 text-left text-sm font-bold">
            <span className="flex-1">겹치는 일정 {hits.length}개</span>
            <span className="text-caption text-sub">{more ? "접기" : "펼치기"}</span>
            <Icon name="down" size={16} className={`text-sub ${more ? "rotate-180" : ""}`} />
          </button>
          {more && (
            <ul className="border-t border-line px-3.5 py-1">
              {hits.map((x) => (
                <li key={`${x.event.id}-${x.date}`} className="flex min-h-11 items-center gap-2.5 py-1">
                  <span aria-hidden className={`w-1 self-stretch rounded-full ${isNavyMeeting(x.event) ? "bg-navy" : eventColor(x.event.color).dot}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{x.event.title}</span>
                    <span className="block text-caption font-normal text-sub">
                      {x.date === date ? "" : `${shortDate(x.date)} `}
                      {windowLabel(x.s, x.e)}
                    </span>
                  </span>
                  <span className="shrink-0 text-caption font-semibold text-sub">{info.skip.includes(x) ? "빼지 않음" : isMeeting(x) ? "확정 모임" : "자동으로 뺌"}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-[13px] leading-normal text-sub">
        <b className="font-semibold text-ink">{MODE_NAME[other]}</b> · {otherText}
      </p>
      <button type="button" onClick={onBase} className="flex min-h-[52px] items-center gap-2 border-t border-line pt-1 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold">평소 플레이 가능 시간</span>
          <span className="block text-caption font-normal text-sub">
            {!hasRoutine(home.routine[mode]) ? "아직 정하지 않았어요" : usual ? `${"일월화수목금토"[weekday(date)]}요일 ${windowLabel(usual.start, usual.end)}${isActive(home.routine[mode]) ? "" : " 사이에 시작"}` : `${"일월화수목금토"[weekday(date)]}요일은 안 돼요`}
          </span>
        </span>
        <Icon name="forward" size={18} className="text-sub" />
      </button>
      <div className="border-t border-line pt-1">
        <AutoApply />
      </div>
    </div>
  );
}

/** 여러 날 선택: 고른 날 → 바꿀 내용 → [적용]. 적용 전에는 아무것도 저장하지 않음 */
function PickBar({
  home,
  events,
  days,
  target,
  stage,
  busy,
  onDays,
  onStage,
  onTime,
  onCancel,
  onApply,
}: {
  home: HomeAvail;
  events: EventRow[];
  days: DateStr[];
  target: ModeTarget;
  stage: { kind: Change["kind"]; time: Time | null } | null;
  busy: boolean;
  onDays: (d: DateStr[]) => void;
  onStage: (s: { kind: Change["kind"]; time: Time | null } | null) => void;
  onTime: () => void;
  onCancel: () => void;
  onApply: () => void;
}) {
  const [all, setAll] = useState(false);
  const n = days.length;
  const modes = modesOf(target);
  const state = (d: DateStr) => modes.map((m) => `${modes.length > 1 ? `${MODE_NAME[m]} ` : ""}${STATUS_NAME[dayInfo(home, events, m, d).status]}`).join(" · ");
  const note = !n
    ? "달을 넘겨도 고른 날은 그대로 있어요."
    : !stage
      ? "아직 바뀐 것은 없어요."
      : `${target === "both" ? "온라인과 오프라인" : MODE_NAME[target]} ${n}일이 ${stage.time ? `${windowLabel(stage.time.start, stage.time.end)} 가능으로` : KIND_DONE[stage.kind]} 바뀌어요.${target === "both" ? "" : ` ${MODE_NAME[otherMode(target)]}은 그대로예요.`}`;
  return (
    <div className="flex flex-col gap-3 max-md:rounded-xl max-md:bg-surface max-md:p-3.5 max-md:shadow-[0_0_0_1px_var(--color-line)]">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <p aria-live="polite" className="text-body font-bold">
          {n ? `${n}일 선택됨` : "바꿀 날짜를 눌러 골라 주세요"}
        </p>
        {n > 0 && (
          <button type="button" onClick={() => onDays([])} className="h-11 shrink-0 px-1 text-[13px] font-semibold text-sub">
            선택 해제
          </button>
        )}
      </div>
      {n > 0 && (
        <div className="-mt-2">
          <div className="flex items-center gap-2 text-[13px] text-sub">
            <span className="min-w-0 flex-1">{modes.map((m) => `${modes.length > 1 ? MODE_NAME[m] : "지금"} ${countStatus(home, events, m, days)}`).join(" / ")}</span>
            <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="flex h-11 shrink-0 items-center font-semibold text-ink">
              {all ? "접기" : "모두 보기"}
              <Icon name="down" size={16} className={all ? "rotate-180" : ""} />
            </button>
          </div>
          {all && (
            <ul className="max-h-[230px] overflow-y-auto border-y border-line">
              {days.map((d) => (
                <li key={d} className="flex min-h-11 items-center gap-2 border-b border-line text-[13px] last:border-0">
                  <b className="shrink-0">{dateLabel(d)}</b>
                  <span className="min-w-0 flex-1 text-caption font-normal text-sub">{state(d)}</span>
                  <button type="button" aria-label={`${dateLabel(d)} 빼기`} onClick={() => onDays(days.filter((x) => x !== d))} className="flex size-11 shrink-0 items-center justify-center text-sub">
                    <Icon name="close" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold">어떻게 바꿀까요?</span>
        <div role="group" aria-label="바꿀 내용" className="flex gap-1.5">
          <KindButton label="가능" sub="하루 종일" on={stage?.kind === "all"} disabled={busy} onClick={() => onStage({ kind: "all", time: null })} />
          <KindButton label="시간 지정" sub={stage?.time ? `${hhmm(stage.time.start)}~` : "시작~종료"} on={stage?.kind === "time"} disabled={busy} onClick={onTime} />
          <KindButton label="불가능" sub="하루 전체" on={stage?.kind === "off"} disabled={busy} onClick={() => onStage({ kind: "off", time: null })} />
          <KindButton label="복원" sub="기본 설정" name="기본 설정으로 복원" on={stage?.kind === "base"} disabled={busy} onClick={() => onStage({ kind: "base", time: null })} />
        </div>
      </div>
      <p aria-live="polite" className="text-[13px] leading-normal text-sub">
        {note}
      </p>
      <div className="flex gap-2">
        <Button variant="ghost" className="shrink-0" disabled={busy} onClick={onCancel}>
          취소
        </Button>
        <Button block className="!px-2" disabled={!n || !stage} loading={busy} onClick={onApply}>
          {n ? `선택한 ${n}일에 적용` : "적용"}
        </Button>
      </div>
    </div>
  );
}
