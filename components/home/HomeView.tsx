"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Badge from "@/components/common/Badge";
import Button from "@/components/common/Button";
import Guide, { type GuideStep } from "@/components/common/Guide";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import Skeleton from "@/components/common/Skeleton";
import { useToast } from "@/components/common/Toast";
import DatePickTitle from "@/components/calendar/DatePickTitle";
import CalendarLayout from "@/components/calendar/CalendarLayout";
import EventEditor, { type EditorTarget } from "@/components/calendar/EventEditor";
import MonthCalendar from "@/components/calendar/MonthCalendar";
import { eventColor } from "@/lib/eventColors";
import Flower, { flowerColor } from "@/components/calendar/Flower";
import Timetable, { type TBlock } from "@/components/calendar/Timetable";
import WeekView from "@/components/calendar/WeekView";
import TodoEditor, { type TodoTarget } from "./TodoEditor";
import TodoList from "./TodoList";
import AvailView, { MeetingMark } from "@/components/avail/AvailView";
import MeetingCategory from "@/components/records/MeetingCategory";
import DayList, { periodText } from "./DayList";
import ConfirmCard from "./ConfirmCard";
import DayPanel from "./DayPanel";
import { offBoth, type HomeAvail } from "@/lib/avail";
import { fetchAvail } from "@/lib/availApi";
import { deleteEvent, errorText, fetchMyEvents } from "@/lib/data";
import { createTodo, deleteTodo, fetchTodos, moveTodos, setTodoDone, TodoBook, type Todo, type TodoCheck, type TodoItem } from "@/lib/todos";
import { elapsedLabel, isNavyMeeting, lengthOf, marksOn, periodLines, periodOn, routineSegments, segmentsOn, untimedOn, type EventRow, type Segment } from "@/lib/schedule";
import { reportFail } from "@/lib/report";
import { useSession } from "@/lib/session";
import { useIsPC } from "@/lib/useMedia";
import { addDays, addMonths, DAY, dateLabel, dday, durationLabel, endLabel, hhmm, monthStart, parseDate, rangeLabel, shortDate, today, weekStart, type DateStr } from "@/lib/time";

/** "토익"을 / "과제"를 */
const eulReul = (w: string) => {
  const c = w.trim().charCodeAt(w.trim().length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? "을" : "를";
};
const OVERDUE_KEY = "moa:overdue-hidden";
/** user_settings.notify에 false로 남기면 다시 안 보임 (모든 기기) */
const HOME_GUIDE = "home_guide";
/** 처음 홈에 온 회원에게 한 번. 이름은 화면의 버튼 그대로 */
const HOME_STEPS: GuideStep[] = [
  { target: "calendar", title: "캘린더에서 한눈에 봐요", text: "날짜를 누르면 그날 일정이 나와요. 꽃 색은 일정 카테고리 색이고, 확정된 모임은 저절로 들어와요." },
  { target: "add", title: "내 일정을 적어 두세요", text: "[일정 추가]로 약속이나 알바를 넣어요. 겹치는 시간은 모임 가능일에서 빠지고, 넣은 일정은 Google · Apple 캘린더에도 추가할 수 있어요." },
  { target: "avail", title: "모임할 수 있는 날을 정해요", text: "[모임 가능일]에서 평소 플레이 가능 시간을 한 번 정해 두면, 모임방에 들어갈 때마다 다시 고르지 않아도 돼요." },
  { target: "rooms", title: "친구와 날짜를 맞춰요", text: "[모임방]에서 모임을 만들고 초대 링크를 보내요. 모두 응답하면 함께 되는 날을 추천해 드려요." },
];
/** "하루 종일 불가능이 옮겨졌어요" 안내를 닫았는지 */
const MOVED_KEY = "moa:off-moved-hidden";

/**
 * H-01 홈: 위 두 탭 [내 일정 | 모임 가능일]. 모임 가능일은 components/avail/AvailView.tsx.
 * 내 일정: 큰 월 캘린더 + 24시간 안 모임 카드 + 그날 칸.
 * 모바일은 캘린더 아래 그날 [일정 N | 할 일 N] 목록, [시간표 보기]는 전체 화면 칸(DayPanel). PC는 캘린더 | 시간표 나란히.
 */
export default function HomeView() {
  const t = today();
  const toast = useToast();
  const pc = useIsPC();
  const { settings, patchSettings } = useSession();
  const [month, setMonth] = useState(monthStart(t));
  const [view, setView] = useState<"month" | "week">("month");
  const [selected, setSelected] = useState<DateStr>(t);
  const [panel, setPanel] = useState(false);
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [avail, setAvail] = useState<Pick<HomeAvail, "days" | "offs"> | null>(null);
  const [main, setMain] = useState<"plan" | "avail">("plan");
  const [movedHidden, setMovedHidden] = useState(() => typeof window === "undefined" || !!localStorage.getItem(MOVED_KEY));
  /** 시간표 위 기간 일정 줄 펼침 */
  const [stripOpen, setStripOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [guided, setGuided] = useState(false);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [meeting, setMeeting] = useState<Segment | null>(null);
  const [legend, setLegend] = useState(false);
  const [selection, setSelection] = useState<{
    start: number;
    end: number;
  } | null>(null);
  const [tab, setTab] = useState<"time" | "todo">("time");
  const [todoData, setTodoData] = useState<{
    todos: Todo[];
    checks: TodoCheck[];
  } | null>(null);
  const [todoFailed, setTodoFailed] = useState(false);
  const [todoEditor, setTodoEditor] = useState<TodoTarget | null>(null);
  const [converting, setConverting] = useState<{
    todo: Todo;
    date: DateStr;
  } | null>(null);
  const [overdueHidden, setOverdueHidden] = useState(() => typeof window !== "undefined" && localStorage.getItem(OVERDUE_KEY) === t);

  const loadTodos = useCallback(async () => {
    try {
      setTodoData(await fetchTodos(today()));
      setTodoFailed(false);
    } catch (e) {
      // 할 일을 못 불러와도 캘린더는 그대로 써요
      setTodoFailed(true);
      reportFail("todo", "load", e);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const [e, a] = await Promise.all([fetchMyEvents(), fetchAvail()]);
      setEvents(e);
      setAvail(a);
      setFailed(false);
    } catch (e) {
      setFailed(true);
      reportFail("home", "load", e);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      // 나의 기록 [원본 일정 보기]: /?date=YYYY-MM-DD 그날을 고른 채로
      const query = new URLSearchParams(window.location.search);
      const d = query.get("date");
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        setMain("plan");
        setSelected(d);
        setMonth(monthStart(d));
        window.history.replaceState(null, "", "/");
      }
      // 도움말에서: /?avail=1 모임 가능일, /?avail=0 내 일정을 연 채로
      if (query.has("avail")) {
        setMain(query.get("avail") === "1" ? "avail" : "plan");
        window.history.replaceState(null, "", "/");
      }
      void load();
      void loadTodos();
    }, 0);
    window.addEventListener("online", loadTodos);
    window.addEventListener("online", load);
    window.addEventListener("moa:categories", load); // 카테고리 색이 바뀌면 꽃 색도
    return () => {
      clearTimeout(id);
      window.removeEventListener("online", load);
      window.removeEventListener("online", loadTodos);
      window.removeEventListener("moa:categories", load);
    };
  }, [load, loadTodos]);

  const list = useMemo(() => events ?? [], [events]);
  const minMonth = addMonths(monthStart(t), -12);
  const maxMonth = addMonths(monthStart(t), 12);

  const home = useMemo<HomeAvail | null>(
    () => avail && settings && { ...avail, routine: { online: settings.routine, offline: settings.routine_offline }, applyEvents: settings.apply_events },
    [avail, settings],
  );

  // 할 일
  const book = useMemo(() => (todoData ? new TodoBook(todoData.todos, todoData.checks) : null), [todoData]);
  const dayItems = book?.itemsOn(selected) ?? [];
  const overdue = selected === t && !overdueHidden ? (book?.overdue(t) ?? []) : [];

  const setCheck = (item: TodoItem, on: boolean) =>
    setTodoData(
      (d) =>
        d && {
          ...d,
          checks: on
            ? [
                ...d.checks,
                {
                  todo_id: item.todo.id,
                  date: item.date,
                  done_at: new Date().toISOString(),
                },
              ]
            : d.checks.filter((c) => !(c.todo_id === item.todo.id && c.date === item.date)),
        },
    );
  const toggleTodo = async (item: TodoItem) => {
    const on = !item.done;
    setCheck(item, on);
    try {
      await setTodoDone(item.todo.id, item.date, on);
      if (on)
        toast(`${item.todo.title}${eulReul(item.todo.title)} 끝냈어요`, {
          label: "되돌리기",
          onClick: async () => {
            setCheck(item, false);
            try {
              await setTodoDone(item.todo.id, item.date, false);
            } catch (e) {
              setCheck(item, true);
              reportFail("todo", "save", e);
              toast("되돌리지 못했어요. 다시 시도해주세요.");
            }
          },
        });
    } catch (e) {
      setCheck(item, !on);
      reportFail("todo", "save", e);
      toast("저장하지 못했어요. 다시 시도해주세요.");
    }
  };
  const bringOverdue = async () => {
    const ids = (book?.overdue(t) ?? []).map((i) => i.todo.id);
    try {
      await moveTodos(ids, t);
      toast(`할 일 ${ids.length}개를 오늘로 가져왔어요`);
      void loadTodos();
    } catch (e) {
      toast(errorText(e));
    }
  };
  const hideOverdue = () => {
    localStorage.setItem(OVERDUE_KEY, t);
    setOverdueHidden(true);
  };
  const quickAdd = async (title: string, categoryId: string | null) => {
    try {
      await createTodo({ title, date: selected, category_id: categoryId, memo: null, repeat: null });
      void loadTodos();
    } catch (e) {
      toast(errorText(e));
      throw e;
    }
  };
  // 곧 시작하는 확정 모임: 24시간 안에 시작하거나 지금 하는 중인 것 하나만
  const [nowMs] = useState(() => Date.now());
  const soon = useMemo(() => {
    const out: { ev: EventRow; date: DateStr; at: number }[] = [];
    for (const ev of list) {
      if (ev.kind !== "meeting") continue;
      const startAt = parseDate(ev.date);
      startAt.setMinutes(ev.start_min);
      const endAt = parseDate(ev.date);
      endAt.setMinutes(ev.end_min);
      if (endAt.getTime() > nowMs && startAt.getTime() - nowMs < 24 * 3600 * 1000) out.push({ ev, date: ev.date, at: startAt.getTime() });
    }
    return out.sort((a, b) => a.at - b.at)[0] ?? null;
  }, [list, nowMs]);

  const segs = segmentsOn(list, selected);
  const untimed = untimedOn(list, selected);
  // 개수는 달력과 같이 셈: 시간이 있는 일정은 시작한 날에만. 전날에서 이어진 것은 따로
  const marks = marksOn(list, selected);
  const carried = segs.filter((s) => s.continued).length;
  const isOff = !!home && offBoth(home, selected);
  const meetings = marks.filter((e) => e.kind === "meeting").length;
  const mine = marks.length - meetings;
  const todoLeft = dayItems.filter((i) => !i.done).length;
  const todoPart = dayItems.length ? (todoLeft ? `할 일 ${todoLeft}개 남음` : "할 일 다 함") : null;
  const summary = [
    selected === t ? "오늘" : null,
    isOff ? "모임 불가능" : null,
    meetings ? `모임 ${meetings}개` : null,
    mine ? `${meetings ? "내 " : ""}일정 ${mine}개` : null,
    carried ? `이어지는 일정 ${carried}개` : null,
    todoPart || (marks.length + carried || isOff ? null : "일정 없음"),
  ]
    .filter(Boolean)
    .join(" · ");

  const openSeg = (s: Segment) => (s.event.kind === "meeting" ? setMeeting(s) : setEditor({ mode: "edit", event: s.event, occurrence: s.occurrence }));
  /** 기간 일정이 하루를 다 덮는 조각: 시간표를 가리지 않게 위 줄로 뺌 */
  const fullPeriod = (s: Segment) => !!s.event.period_end_min && s.start === 0 && s.end === DAY;
  const blocksOn = (d: DateStr) =>
    segmentsOn(list, d)
      .filter((s) => !fullPeriod(s))
      .map(toBlock);
  const toBlock = (s: Segment): TBlock => ({
    key: `${s.event.id}-${s.occurrence}-${s.start}`,
    start: s.start,
    end: s.end,
    tone: isNavyMeeting(s.event) ? "meeting" : "mine",
    badge: s.event.kind === "meeting" && !isNavyMeeting(s.event) ? "모임" : undefined,
    className: isNavyMeeting(s.event) ? undefined : `${eventColor(s.event.color).block} ${eventColor(s.event.color).line} text-ink`,
    // 제목 앞에 시작 시간: [14:00] 오버워치
    ...(s.event.period_end_min
      ? { title: s.event.title ?? "", sub: s.continued ? `~ ${hhmm(s.end)} 끝` : `${hhmm(s.start)} 시작 · ${elapsedLabel(lengthOf(s.event))}`, side: true }
      : { title: `[${hhmm(s.event.start_min)}] ${s.event.title ?? ""}`, sub: `~ ${endLabel(s.event.end_min, { short: true })} · ${durationLabel(s.event.end_min - s.event.start_min)}` }),
    continued: s.continued,
    onClick: () => openSeg(s),
  });

  const next = addDays(selected, 1);

  const calendarControls = (
    <ViewToggle view={view} onChange={setView} />
  );
  /** 날짜를 옮기면 월 보기의 달도 같이 (주 보기에서 넘긴 뒤 월로 바꿔도 그 달이 보이게). 달력이 넘어가는 범위 안에서만 */
  const maxDay = addDays(addMonths(maxMonth, 1), -1);
  const goToDay = (d: DateStr) => {
    const v = d < minMonth ? minMonth : d > maxDay ? maxDay : d;
    setSelected(v);
    setMonth(monthStart(v));
  };
  const calendar = (
    <div data-guide="calendar">
      {view === "month" ? (
        <MonthCalendar
          month={month}
          onMonthChange={(m) => {
            setMonth(m);
            setSelected(m === monthStart(t) ? t : m);
          }}
          minMonth={minMonth}
          maxMonth={maxMonth}
          selected={selected}
          onSelect={(d) => {
            setSelected(d);
            if (d.slice(0, 7) !== month.slice(0, 7)) setMonth(monthStart(d));
          }}
          lines={(w) => periodLines(list, w)}
          onToday={() => {
            setMonth(monthStart(t));
            setSelected(t);
          }}
          titleAside={<LegendButton onClick={() => setLegend(true)} />}
          controls={calendarControls}
          look={(d) => {
            if (!events) return { flower: { colors: [] } };
            const off = !!home && offBoth(home, d);
            const ss = marksOn(list, d);
            // 꽃 색: 카테고리를 안 고른 확정 모임(남색) 먼저, 그다음 카테고리 색을 나온 순서대로 (같은 색은 한 번만)
            const keys = [...new Set(ss.map((e) => (isNavyMeeting(e) ? "meeting" : (e.color ?? "gray"))))].sort((a, b) => Number(b === "meeting") - Number(a === "meeting"));
            const spans = ss.flatMap((e) => (e.period_end_min && e.all_day ? [`${e.title} ${periodOn(e, d)!.nth}일차`] : []));
            const b = book && d.slice(0, 7) === month.slice(0, 7) ? book.badge(d, t) : { left: 0, total: 0 };
            return {
              flower: {
                colors: keys.map((k) => flowerColor(k === "gray" ? null : k)),
                off,
              },
              label: [off ? "모임 불가능" : null, ...spans, ss.length ? `일정 ${ss.length}개` : null, b.total ? (b.left ? `할 일 ${b.left}개 남음` : "할 일 다 함") : null].filter(Boolean).join(", ") || undefined,
              corner: b.left ? <TodoDot /> : undefined,
              // 꽃이 카테고리 색이면 모임인지 안 보여서 게임 패드로 표시
              marks: ss.some((e) => e.kind === "meeting" && !isNavyMeeting(e)) ? <MeetingMark /> : undefined,
            };
          }}
        />
      ) : (
        <WeekCalendar selected={selected} setSelected={goToDay} min={minMonth} max={maxDay} events={list} isOff={(d) => !!home && offBoth(home, d)} onLegend={() => setLegend(true)} toggle={calendarControls} />
      )}
    </div>
  );

  const below = failed ? (
    <div className="flex flex-col items-center gap-2 rounded-xl bg-surface p-5 text-center shadow-[0_0_0_1px_var(--color-line)]">
      <p className="text-body font-bold">일정을 불러오지 못했어요</p>
      <p className="text-caption font-normal text-sub">인터넷 연결을 확인하고 다시 시도해 주세요</p>
      <Button size="sm" variant="soft" onClick={load}>
        다시 시도
      </Button>
    </div>
  ) : soon ? (
    <button
      type="button"
      aria-label={`곧 시작하는 모임 ${soon.ev.title}`}
      onClick={() => setMeeting({ event: soon.ev, occurrence: soon.date, start: soon.ev.start_min, end: soon.ev.end_min, continued: false })}
      className="flex w-full items-center gap-3 rounded-xl bg-surface px-3.5 py-2.5 text-left shadow-[0_0_0_1px_var(--color-line)]"
    >
      <Badge tone="dday">{soon.at <= nowMs && !soon.ev.all_day ? "진행 중" : soon.date === t ? "오늘" : "내일"}</Badge>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{soon.ev.title}</span>
        <span className="block text-caption font-normal text-sub">
          {shortDate(soon.date)} {soon.ev.all_day ? "· 시간 미정" : `${hhmm(soon.ev.start_min)} 시작`}
        </span>
      </span>
      <MiniAvatars names={soon.ev.meeting?.members.map((m) => m.name) ?? []} />
    </button>
  ) : null;

  const addEvent = () => setEditor({ mode: "new", date: selected, start: 19 * 60, end: 20 * 60 });
  const dayPick = <DatePickTitle value={selected} min={minMonth} max={maxDay} onChange={goToDay} />;
  const daySummary = <p className="text-caption font-normal text-sub">{summary}</p>;
  const dayTitle = (
    <>
      {dayPick}
      {daySummary}
    </>
  );
  const timeButtons = (
    // 보이는 높이는 36, 누르는 높이는 44
    <Button data-guide="add" size="sm" className="relative shrink-0 after:absolute after:-inset-y-1 after:inset-x-0" onClick={addEvent}>
      <Icon name="plus" size={16} className="text-lime" />
      일정 추가
    </Button>
  );
  const selectionBar = selection ? (
    <div className="flex gap-2">
      <Button variant="ghost" onClick={() => setSelection(null)}>
        취소
      </Button>
      <Button
        block
        onClick={() => {
          setEditor({ mode: "new", date: selected, start: selection.start, end: selection.end });
          setSelection(null);
        }}
      >
        {rangeLabel(selection.start, selection.end)} 일정 추가
      </Button>
    </div>
  ) : undefined;
  const openUntimed = (ev: EventRow) =>
    ev.kind === "meeting"
      ? setMeeting({ event: ev, occurrence: ev.date, start: ev.start_min, end: ev.end_min, continued: false })
      : setEditor({ mode: "edit", event: ev, occurrence: ev.period_end_min ? ev.date : selected });
  const spans = [...untimed.filter((ev) => ev.period_end_min), ...segs.filter(fullPeriod).map((s) => s.event)];
  const untimedDay = untimed.filter((ev) => !ev.period_end_min);
  // 시간표와 같이 스크롤되면 안 보여서 머리에 붙여 둠
  const untimedStrip = untimed.length + spans.length > 0 && (
    <div className="max-h-[40dvh] overflow-y-auto p-px">
      {untimedDay.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="시간 없는 일정">
          {untimedDay.map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => openUntimed(ev)}
              className={`flex h-9 max-w-full items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ${isNavyMeeting(ev) ? "bg-navy text-white" : eventColor(ev.color).chip}`}
            >
              <span className="truncate">{ev.title}</span>
              {ev.kind === "meeting" ? <span className={`shrink-0 text-caption ${isNavyMeeting(ev) ? "text-white/80" : "text-navy"}`}>· 모임</span> : ev.blocks_day && <span className="shrink-0 text-caption text-gray-text">· 모임 불가능</span>}
            </button>
          ))}
        </div>
      )}
      {spans.length > 0 && (
        <div className={`rounded-lg bg-surface shadow-[0_0_0_1px_var(--color-line)] ${untimedDay.length ? "mt-2" : ""}`}>
          <button type="button" aria-expanded={stripOpen} onClick={() => setStripOpen(!stripOpen)} className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-[13px] font-bold">
            <span className="flex shrink-0 gap-1" aria-hidden>
              {spans.slice(0, 3).map((ev) => (
                <span key={ev.id} className={`size-2 rounded-full ${eventColor(ev.color).dot}`} />
              ))}
            </span>
            <span className="min-w-0 flex-1 truncate">{spans.length === 1 && !stripOpen ? spans[0].title : `기간 일정 ${spans.length}개`}</span>
            <span className="shrink-0 text-caption text-sub">{stripOpen ? "접기" : "펼치기"}</span>
          </button>
          {stripOpen && (
            <ul className="border-t border-line px-1.5 py-1">
              {spans.map((ev) => (
                <li key={ev.id}>
                  <button type="button" onClick={() => openUntimed(ev)} className={`my-1 flex min-h-11 w-full flex-col justify-center rounded-sm px-3 py-1 text-left ${eventColor(ev.color).block} ${eventColor(ev.color).line}`}>
                    <span className="max-w-full truncate text-[13px] font-bold">{ev.title}</span>
                    <span className="text-caption font-normal text-sub">{periodText(ev, selected)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
  const timetable = !events ? (
    <div className="flex flex-col gap-2 pt-2">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-10 w-3/4" />
    </div>
  ) : (
      <Timetable
        resetKey={selected}
        focusEvents={pc}
        blocks={blocksOn(selected)}
        routine={routineSegments(settings?.routine, selected)}
        dayOff={false}
        selection={selection}
        onSelectionChange={setSelection}
        onEmptyClick={(min) => setEditor({ mode: "new", date: selected, start: min, end: min + 30 })}
        emptyHint="빈칸을 눌러 일정을 추가해보세요."
        nextDay={{
          label: `다음날 ${shortDate(next)}`,
          blocks: blocksOn(next),
        }}
      />
  );
  const todoPane = !todoData && todoFailed ? (
    <div className="flex flex-col items-center gap-2 rounded-xl bg-surface p-5 text-center shadow-[0_0_0_1px_var(--color-line)]">
      <p className="text-body font-bold">할 일을 불러오지 못했어요</p>
      <Button size="sm" variant="soft" onClick={loadTodos}>
        다시 시도
      </Button>
    </div>
  ) : !todoData ? (
    <div className="flex flex-col gap-2 pt-2">
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-3/4" />
    </div>
  ) : (
    <TodoList
      items={dayItems}
      overdue={overdue}
      onToggle={toggleTodo}
      onOpen={(i) => setTodoEditor({ mode: "edit", todo: i.todo, occurrence: i.date })}
      onBringOverdue={bringOverdue}
      onDismissOverdue={hideOverdue}
      onQuickAdd={quickAdd}
    />
  );

  const tabs = <DayTabs tab={tab} onChange={setTab} counts={{ time: marks.length, todo: todoLeft }} pc={pc} />;
  const endGuide = () => {
    setGuided(true);
    void patchSettings({ notify: { ...settings?.notify, [HOME_GUIDE]: false } }).catch(() => {});
  };
  const editors = (
    <>
      {events && settings && settings.notify?.[HOME_GUIDE] !== false && !guided && <Guide name="처음 안내" steps={HOME_STEPS} onDone={endGuide} />}
      <EventEditor
        target={editor}
        onClose={() => {
          setEditor(null);
          setConverting(null);
        }}
        onSaved={() => {
          void load();
          if (converting) {
            // 할 일 → 일정: 일정이 저장되면 할 일은 지워요 (반복이면 그날만)
            void deleteTodo(converting.todo, converting.date, converting.todo.repeat ? "this" : "all")
              .catch((e) => {
                reportFail("todo", "delete", e);
                toast("일정은 추가했지만 할 일을 지우지 못했어요. 할 일에서 지워 주세요.");
              })
              .then(loadTodos);
            setTab("time");
          }
        }}
      />
      <TodoEditor
        target={todoEditor}
        onClose={() => setTodoEditor(null)}
        onSaved={loadTodos}
        onMakeEvent={(todo, date) => {
          setTodoEditor(null);
          setConverting({ todo, date });
          setEditor({
            mode: "new",
            date,
            start: 19 * 60,
            end: 20 * 60,
            prefill: {
              title: todo.title,
              categoryId: todo.category_id,
              memo: todo.memo,
            },
          });
        }}
      />
      <MeetingCard seg={meeting} onClose={() => setMeeting(null)} onRemoved={load} onCategory={load} />
      <Modal open={legend} title="캘린더 표시" actions={[]} cancelLabel="닫기" onClose={() => setLegend(false)} description={<Legend />} />
    </>
  );

  const mainTabs = <MainTabs tab={main} onChange={setMain} />;
  if (main === "avail")
    return (
      <div className="mx-auto flex w-full flex-col gap-3 px-4 pb-6 pt-2 md:max-w-6xl md:gap-5 md:px-6 md:pt-6">
        {mainTabs}
        <AvailView
          home={home}
          events={events}
          below={failed ? below : undefined}
          selected={selected}
          onSelect={setSelected}
          month={month}
          onMonth={setMonth}
          minMonth={monthStart(t)}
          maxMonth={maxMonth}
          maxDay={maxDay}
          reload={load}
          pc={pc}
        />
      </div>
    );
  // 예전에 표시해 둔 "하루 종일 불가능"이 있는 사람에게만 한 번
  const moved = !movedHidden && !!avail?.offs.length && (
    <div className="flex items-center gap-1 rounded-xl bg-routine py-1 pl-4 pr-1">
      <p className="min-w-0 flex-1 py-2 text-[13px] leading-normal">
        <b>하루 종일 불가능은 [모임 가능일]로 옮겼어요</b>
        <br />
        <span className="text-sub">표시해 둔 날은 그대로 있어요.</span>
      </p>
      <button type="button" onClick={() => setMain("avail")} className="h-11 shrink-0 px-2 text-[13px] font-bold text-navy">
        보기
      </button>
      <button
        type="button"
        aria-label="안내 닫기"
        onClick={() => {
          localStorage.setItem(MOVED_KEY, "1");
          setMovedHidden(true);
        }}
        className="flex size-11 shrink-0 items-center justify-center text-sub"
      >
        <Icon name="close" size={18} />
      </button>
    </div>
  );

  if (pc)
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-6 pt-6">
        {mainTabs}
        <ConfirmCard />
        {moved}
        <CalendarLayout
          pcHeight="calc(100dvh - 240px)"
          calendar={calendar}
          below={below}
          header={
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">{dayTitle}</div>
                {tab === "time" && timeButtons}
              </div>
              {tabs}
              {tab === "time" && untimedStrip}
            </div>
          }
          footer={tab === "time" ? selectionBar : undefined}
        >
          {tab === "todo" ? todoPane : timetable}
        </CalendarLayout>
        {editors}
      </div>
    );

  return (
    <div className="mx-auto flex w-full flex-col gap-4 px-4 pb-6 pt-2">
      {mainTabs}
      <ConfirmCard />
      {moved}
      {calendar}
      {below}
      <section aria-label="그날" className="flex flex-col gap-3">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            {dayPick}
            {timeButtons}
          </div>
          {daySummary}
        </div>
        {tabs}
        {tab === "todo" ? (
          todoPane
        ) : !events ? (
          // 못 불러왔으면 위에 안내가 있으니 불러오는 중처럼 보이지 않게
          !failed && <Skeleton className="h-14 w-full rounded-xl" />
        ) : (
          <DayList
            date={selected}
            segs={segs}
            untimed={untimed}
            onOpenUntimed={openUntimed}
            onOpen={openSeg}
            onTimetable={() => setPanel(true)}
          />
        )}
      </section>
      <DayPanel
        open={panel}
        onClose={() => {
          setPanel(false);
          setSelection(null);
        }}
        header={dayTitle}
        strip={untimedStrip}
        footer={selectionBar ?? <div className="flex justify-end gap-2">{timeButtons}</div>}
      >
        {timetable}
      </DayPanel>
      {editors}
    </div>
  );
}

/** 홈 맨 위 두 탭 */
function MainTabs({ tab, onChange }: { tab: "plan" | "avail"; onChange: (t: "plan" | "avail") => void }) {
  return (
    <div role="tablist" aria-label="홈 보기" className="flex h-11 border-b border-line md:w-[320px]">
      {(["plan", "avail"] as const).map((v) => (
        <button
          key={v}
          data-guide={v === "avail" ? "avail" : undefined}
          type="button"
          role="tab"
          aria-selected={tab === v}
          onClick={() => onChange(v)}
          className={`-mb-px flex-1 border-b-2 text-body font-bold ${tab === v ? "border-navy text-ink" : "border-transparent text-sub"}`}
        >
          {v === "plan" ? "내 일정" : "모임 가능일"}
        </button>
      ))}
    </div>
  );
}

/** 그날 칸 전환: 모바일 [일정 N | 할 일 N], PC [시간표 | 할 일 N] */
function DayTabs({ tab, onChange, counts, pc }: { tab: "time" | "todo"; onChange: (t: "time" | "todo") => void; counts: { time: number; todo: number }; pc: boolean }) {
  return (
    <div role="tablist" aria-label="그날 보기" className="flex h-11 rounded-full bg-fill p-1">
      {(["time", "todo"] as const).map((v) => {
        const n = v === "time" ? (pc ? 0 : counts.time) : counts.todo;
        return (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={tab === v}
            onClick={() => onChange(v)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] font-bold ${tab === v ? "bg-surface text-ink shadow-[0_1px_2px_rgba(31,42,68,0.15)]" : "text-sub"}`}
          >
            {v === "time" ? (pc ? "시간표" : "일정") : "할 일"}
            {n > 0 && <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-navy px-1 text-[11px] text-white">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** 꽃 오른쪽 위: 남은 할 일이 있으면 작은 점 (다 끝낸 날은 표시 없음) */
function TodoDot() {
  return <span className="block size-2 rounded-full bg-ink shadow-[0_0_0_2px_var(--color-cream)]" />;
}

function WeekCalendar({
  selected,
  setSelected,
  min,
  max,
  events,
  isOff,
  onLegend,
  toggle,
}: {
  selected: DateStr;
  setSelected: (d: DateStr) => void;
  /** 넘길 수 있는 첫날·마지막 날 (월 보기와 같음) */
  min: DateStr;
  max: DateStr;
  events: EventRow[];
  isOff: (d: DateStr) => boolean;
  onLegend: () => void;
  toggle: React.ReactNode;
}) {
  const start = weekStart(selected);
  const end = addDays(start, 6);
  const s = parseDate(start);
  const e = parseDate(end);
  const title = s.getMonth() === e.getMonth() ? `${s.getMonth() + 1}월 ${s.getDate()}일 ~ ${e.getDate()}일` : `${s.getMonth() + 1}월 ${s.getDate()}일 ~ ${e.getMonth() + 1}월 ${e.getDate()}일`;
  return (
    <div>
      <div className="flex items-center gap-1.5 pb-2">
        <h2 className="text-title2 font-extrabold tracking-[-0.02em]">{title}</h2>
        <LegendButton onClick={onLegend} />
        <div className="ml-auto flex items-center gap-1">
          {toggle}
          <button type="button" aria-label="이전 주" disabled={start <= min} onClick={() => setSelected(addDays(selected, -7))} className="flex size-9 items-center justify-center disabled:text-faint">
            <Icon name="back" size={20} />
          </button>
          <button type="button" aria-label="다음 주" disabled={end >= max} onClick={() => setSelected(addDays(selected, 7))} className="flex size-9 items-center justify-center disabled:text-faint">
            <Icon name="forward" size={20} />
          </button>
        </div>
      </div>
      <WeekView start={start} events={events} isOff={isOff} selected={selected} onSelect={setSelected} />
    </div>
  );
}

function ViewToggle({ view, onChange }: { view: "month" | "week"; onChange: (v: "month" | "week") => void }) {
  return (
    <div role="radiogroup" aria-label="보기" className="flex h-8 rounded-full bg-fill p-0.5">
      {(["month", "week"] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={view === v}
          onClick={() => onChange(v)}
          className={`w-9 rounded-full text-caption font-bold ${view === v ? "bg-surface text-ink shadow-[0_1px_2px_rgba(31,42,68,0.15)]" : "text-sub"}`}
        >
          {v === "month" ? "월" : "주"}
        </button>
      ))}
    </div>
  );
}

function LegendButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" aria-label="캘린더 표시 설명" onClick={onClick} className="flex size-7 items-center justify-center text-gray-strong">
      <Icon name="info" size={16} />
    </button>
  );
}

function Legend() {
  const f = (colors: string[], o: { today?: boolean; selected?: boolean; off?: boolean } = {}) => (
    <span className="relative size-6">
      <Flower colors={colors} size={24} {...o} />
    </span>
  );
  const rows: [React.ReactNode, string][] = [
    [f([flowerColor("meeting")]), "확정된 모임 (카테고리를 고르지 않으면 남색)"],
    [
      <span key="m" className="relative flex size-6 items-center justify-center">
        <MeetingMark inline />
      </span>,
      "카테고리를 고른 모임 (꽃은 카테고리 색)",
    ],
    [f([flowerColor("red")]), "내 일정 (카테고리 색, 기본은 회색)"],
    [f([flowerColor("meeting"), flowerColor("blue"), flowerColor("green")]), "여러 일정이면 꽃잎을 나눠 섞어요"],
    [<span key="p" className="h-[3px] w-6 rounded-full bg-ev-green" />, "여러 날 이어지는 일정"],
    [f([], { today: true }), "오늘 (가운데 라임)"],
    [f([], { selected: true }), "선택한 날"],
    [f([], { off: true }), "모임 불가능으로 정한 날"],
    [f([flowerColor("blue")], { off: true }), "모임 불가능인데 일정도 있는 날"],
    [<span key="r" className="size-5 rounded-xs bg-routine shadow-[inset_0_0_0_1px_var(--color-line)]" />, "평소 온라인 플레이 가능 시간 (시간표 배경)"],
    [<TodoDot key="t" />, "남은 할 일이 있어요 (반복 할 일은 오늘만 세요)"],
  ];
  return (
    <div className="flex flex-col gap-2.5 pt-1 text-sm text-ink">
      {rows.map(([icon, label]) => (
        <div key={label} className="flex items-center gap-3">
          <span className="flex w-6 justify-center">{icon}</span>
          {label}
        </div>
      ))}
      <p className="mt-1 text-caption font-normal text-sub">시간이 있는 일정은 시작한 날에만 색이 보여요. 되는 날과 안 되는 날은 [모임 가능일]에서 정해요.</p>
    </div>
  );
}

export function MiniAvatars({ names, max = 3 }: { names: string[]; max?: number }) {
  const shown = names.slice(0, max);
  return (
    <span className="flex" aria-label={`멤버 ${names.length}명`}>
      {shown.map((n, i) => (
        <span key={i} className={`flex size-7 items-center justify-center rounded-full bg-sky text-[11px] font-bold shadow-[0_0_0_2px_var(--color-surface)] ${i ? "-ml-2" : ""}`}>
          {n.slice(0, 1)}
        </span>
      ))}
      {names.length > max && (
        <span className="-ml-2 flex size-7 items-center justify-center rounded-full bg-fill text-[10px] font-bold shadow-[0_0_0_2px_var(--color-surface)]">+{names.length - max}</span>
      )}
    </span>
  );
}

/** 확정된 모임 블록을 누르면: 모임 카드 (고칠 수 없음, 모임방으로 가기 / 방이 삭제됐으면 내 캘린더에서 지우기) */
function MeetingCard({ seg, onClose, onRemoved, onCategory }: { seg: Segment | null; onClose: () => void; onRemoved: () => void; onCategory: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const me = useSession().user?.id;
  const [confirm, setConfirm] = useState(false);
  const removing = useRef(false);
  if (!seg) return null;
  const ev = seg.event;
  const gone = !ev.meeting_room_id;
  const members = ev.meeting?.members ?? [];
  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={ev.title}
        aside={gone ? <Badge tone="talking">모임방이 삭제됐어요</Badge> : <Badge tone="confirmed">확정 · {dday(seg.occurrence)}</Badge>}
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" block onClick={onClose}>
              닫기
            </Button>
            {gone ? (
              <Button variant="outline" block className="!text-danger-text" onClick={() => setConfirm(true)}>
                내 캘린더에서 지우기
              </Button>
            ) : (
              <Button block onClick={() => router.push(`/rooms/${ev.meeting_room_id}`)}>
                모임방으로 가기
              </Button>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-body font-bold">
            {dateLabel(seg.occurrence)} {ev.all_day ? "· 시간 미정" : `${hhmm(ev.start_min)} ~ ${endLabel(ev.end_min, { short: true })}`}
          </p>
          {ev.meeting && (
            <p className="text-sm text-sub">
              {ev.meeting.game} · 멤버 {members.length}명
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {members.map((m, i) => (
              <span key={i} className="flex h-8 items-center gap-1 rounded-full bg-sky-light px-3 text-[13px] font-semibold">
                {m.host && <Icon name="crown" size={13} className="text-navy" />}
                {m.name}
              </span>
            ))}
          </div>
          {ev.meeting_room_id && me && <MeetingCategory roomId={ev.meeting_room_id} me={me} onSaved={onCategory} />}
          <p className="rounded-lg bg-cream p-3 text-caption font-normal text-sub">
            {gone ? "모임방은 없어졌지만 내 캘린더에는 기록으로 남아 있어요." : "확정된 모임은 여기서 고칠 수 없어요. 바꾸려면 모임방에서 변경을 요청해요."}
          </p>
        </div>
      </Sheet>
      <Modal
        open={confirm}
        title="내 캘린더에서 지울까요?"
        description="다른 멤버의 캘린더에는 그대로 남아요."
        actions={[
          {
            label: "삭제",
            danger: true,
            onClick: async () => {
              if (removing.current) return;
              removing.current = true;
              try {
                await deleteEvent(ev, seg.occurrence, "all");
              } catch (e) {
                // 창을 닫지 않고 그대로 두어 다시 누를 수 있게
                reportFail("event", "delete", e);
                return toast(errorText(e, "지우지 못했어요. 다시 시도해주세요."));
              } finally {
                removing.current = false;
              }
              setConfirm(false);
              onClose();
              toast("내 캘린더에서 지웠어요");
              onRemoved();
            },
          },
        ]}
        onClose={() => setConfirm(false)}
      />
    </>
  );
}
