"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Badge from "@/components/common/Badge";
import Button from "@/components/common/Button";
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
import DayList from "./DayList";
import DayPanel from "./DayPanel";
import DayOffBar, { PickDaysButton, PickedMark } from "./DayOffPicker";
import { deleteEvent, errorText, fetchDayOffs, fetchMyEvents, setDayOff, setDayOffs as saveDayOffs } from "@/lib/data";
import { createTodo, deleteTodo, fetchTodos, moveTodos, setTodoDone, TodoBook, type Todo, type TodoCheck, type TodoItem } from "@/lib/todos";
import { routineSegments, segmentsOn, untimedOn, type EventRow, type Segment } from "@/lib/schedule";
import { useSession } from "@/lib/session";
import { useIsPC } from "@/lib/useMedia";
import { addDays, addMonths, dateLabel, dday, durationLabel, endLabel, hhmm, monthStart, parseDate, rangeLabel, shortDate, today, weekStart, type DateStr } from "@/lib/time";

/** "토익"을 / "과제"를 */
const eulReul = (w: string) => {
  const c = w.trim().charCodeAt(w.trim().length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? "을" : "를";
};
const OVERDUE_KEY = "moa:overdue-hidden";

/**
 * H-01 홈: 큰 월 캘린더 + 24시간 안 모임 카드 + 그날 칸.
 * 모바일은 캘린더 아래 그날 [일정 N | 할 일 N] 목록, [시간표 보기]는 전체 화면 칸(DayPanel). PC는 캘린더 | 시간표 나란히.
 */
export default function HomeView() {
  const t = today();
  const toast = useToast();
  const pc = useIsPC();
  const { settings } = useSession();
  const [month, setMonth] = useState(monthStart(t));
  const [view, setView] = useState<"month" | "week">("month");
  const [selected, setSelected] = useState<DateStr>(t);
  const [panel, setPanel] = useState(false);
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [dayOffs, setDayOffs] = useState<DateStr[]>([]);
  /** 여러 날 선택 중이면 고른 날들, 아니면 null */
  const [picked, setPicked] = useState<DateStr[] | null>(null);
  const [saving, setSaving] = useState<"off" | "on" | null>(null);
  const [failed, setFailed] = useState(false);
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
  const [todoEditor, setTodoEditor] = useState<TodoTarget | null>(null);
  const [converting, setConverting] = useState<{
    todo: Todo;
    date: DateStr;
  } | null>(null);
  const [overdueHidden, setOverdueHidden] = useState(() => typeof window !== "undefined" && localStorage.getItem(OVERDUE_KEY) === t);

  const loadTodos = useCallback(async () => {
    try {
      setTodoData(await fetchTodos(today()));
    } catch {
      // 할 일을 못 불러와도 캘린더는 그대로 써요
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const [e, d] = await Promise.all([fetchMyEvents(), fetchDayOffs()]);
      setEvents(e);
      setDayOffs(d);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      // 나의 기록 [원본 일정 보기]: /?date=YYYY-MM-DD 그날을 고른 채로
      const d = new URLSearchParams(window.location.search).get("date");
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        setSelected(d);
        setMonth(monthStart(d));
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

  const putDayOffs = (dates: DateStr[], on: boolean) => setDayOffs((d) => (on ? [...new Set([...d, ...dates])] : d.filter((x) => !dates.includes(x))));
  const toggleDayOff = async (date: DateStr) => {
    if (!events) return; // 불러오는 중에는 바꾸지 않음
    const on = !dayOffs.includes(date);
    setDayOffs((d) => (on ? [...d, date] : d.filter((x) => x !== date)));
    try {
      await setDayOff(date, on);
      const day = Number(date.slice(8));
      toast(on ? `${day}일을 종일 불가능으로 바꿨어요` : `${day}일 종일 불가능을 풀었어요`, {
        label: "되돌리기",
        onClick: async () => {
          putDayOffs([date], !on);
          try {
            await setDayOff(date, !on);
          } catch {
            putDayOffs([date], on);
            toast("되돌리지 못했어요. 다시 시도해주세요.");
          }
        },
      });
    } catch {
      setDayOffs((d) => (on ? d.filter((x) => x !== date) : [...d, date]));
      toast("저장하지 못했어요. 다시 시도해주세요.");
    }
  };

  // 여러 날 선택: 달력에서 고른 날을 한 번에 종일 불가능으로 바꾸거나 풀기 (일정은 건드리지 않음)
  const startPicking = () => {
    setView("month");
    setMonth(monthStart(selected)); // 주 보기에서 눌러도 보던 달로
    setPicked([]);
  };
  const stopPicking = () => {
    setPicked(null);
    // 고르는 동안 달을 넘겼으면 그날 칸도 보고 있는 달로
    if (selected.slice(0, 7) !== month.slice(0, 7)) setSelected(month === monthStart(t) ? t : month);
  };
  const applyPicked = async (on: boolean) => {
    if (!picked?.length || saving) return;
    const changed = picked.filter((d) => dayOffs.includes(d) !== on);
    if (!changed.length) {
      toast(on ? "이미 종일 불가능인 날이에요" : "종일 불가능으로 바꾼 날이 없어요");
      return;
    }
    setSaving(on ? "off" : "on");
    try {
      await saveDayOffs(changed, on);
      putDayOffs(changed, on);
      stopPicking();
      toast(on ? `날짜 ${changed.length}개를 종일 불가능으로 바꿨어요` : `날짜 ${changed.length}개의 종일 불가능을 풀었어요`, {
        label: "되돌리기",
        // 원래 그 상태였던 날은 빼고, 이번에 바뀐 날만
        onClick: async () => {
          putDayOffs(changed, !on);
          try {
            await saveDayOffs(changed, !on);
          } catch {
            putDayOffs(changed, on);
            toast("되돌리지 못했어요. 다시 시도해주세요.");
          }
        },
      });
    } catch {
      toast("저장하지 못했어요. 다시 시도해주세요.");
    } finally {
      setSaving(null);
    }
  };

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
            await setTodoDone(item.todo.id, item.date, false).catch(() => {});
          },
        });
    } catch {
      setCheck(item, !on);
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
  const isOff = dayOffs.includes(selected);
  const meetings = [...segs.map((s) => s.event), ...untimed].filter((e) => e.kind === "meeting").length;
  const mine = segs.length + untimed.length - meetings;
  const todoLeft = dayItems.filter((i) => !i.done).length;
  const todoPart = dayItems.length ? (todoLeft ? `할 일 ${todoLeft}개 남음` : "할 일 다 함") : null;
  // 종일 불가능이어도 그날 일정은 그대로 세서 보여줌
  const summary = [
    selected === t ? "오늘" : null,
    isOff ? "종일 불가능" : null,
    meetings ? `모임 ${meetings}개` : null,
    mine ? `${meetings ? "내 " : ""}일정 ${mine}개` : null,
    todoPart || (meetings + mine || isOff ? null : "일정 없음"),
  ]
    .filter(Boolean)
    .join(" · ");

  const openSeg = (s: Segment) => (s.event.kind === "meeting" ? setMeeting(s) : setEditor({ mode: "edit", event: s.event, occurrence: s.occurrence }));
  const toBlock = (s: Segment): TBlock => ({
    key: `${s.event.id}-${s.occurrence}-${s.start}`,
    start: s.start,
    end: s.end,
    tone: s.event.kind === "meeting" ? "meeting" : "mine",
    className: s.event.kind === "meeting" ? undefined : `${eventColor(s.event.color).block} ${eventColor(s.event.color).line} text-ink`,
    // 제목 앞에 시작 시간: [14:00] 오버워치
    title: `[${hhmm(s.event.start_min)}] ${s.event.title ?? ""}`,
    sub: `~ ${endLabel(s.event.end_min, { short: true })} · ${durationLabel(s.event.end_min - s.event.start_min)}`,
    continued: s.continued,
    onClick: () => openSeg(s),
  });

  const next = addDays(selected, 1);

  // 달력 제목 줄이 좁으면(1024 미만) 달력 아래로 내림
  const calendarControls = (
    <>
      <PickDaysButton onClick={startPicking} disabled={!events} className="hidden lg:flex" />
      <ViewToggle view={view} onChange={setView} />
    </>
  );
  /** 날짜를 옮기면 월 보기의 달도 같이 (주 보기에서 넘긴 뒤 월로 바꿔도 그 달이 보이게). 달력이 넘어가는 범위 안에서만 */
  const maxDay = addDays(addMonths(maxMonth, 1), -1);
  const goToDay = (d: DateStr) => {
    const v = d < minMonth ? minMonth : d > maxDay ? maxDay : d;
    setSelected(v);
    setMonth(monthStart(v));
  };
  const calendar = (
    <div>
      {view === "month" ? (
        <MonthCalendar
          month={month}
          onMonthChange={(m) => {
            setMonth(m);
            if (picked) return; // 고르는 중에는 달만 넘김
            setSelected(m === monthStart(t) ? t : m);
          }}
          minMonth={minMonth}
          maxMonth={maxMonth}
          selected={selected}
          onSelect={(d) => {
            if (picked) {
              if (!saving) setPicked(picked.includes(d) ? picked.filter((x) => x !== d) : [...picked, d]);
              return;
            }
            setSelected(d);
            if (d.slice(0, 7) !== month.slice(0, 7)) setMonth(monthStart(d));
          }}
          onLongPress={picked ? undefined : toggleDayOff}
          onToday={() => {
            setMonth(monthStart(t));
            if (!picked) setSelected(t);
          }}
          titleAside={<LegendButton onClick={() => setLegend(true)} />}
          controls={picked ? undefined : calendarControls}
          look={(d) => {
            if (!events) return { flower: { colors: [] } };
            const off = dayOffs.includes(d);
            const ss = [...segmentsOn(list, d).map((s) => s.event), ...untimedOn(list, d)];
            // 꽃 색: 확정 모임(남색) 먼저, 그다음 카테고리 색을 나온 순서대로 (같은 색은 한 번만)
            const keys = [...new Set(ss.map((e) => (e.kind === "meeting" ? "meeting" : (e.color ?? "gray"))))].sort((a, b) => Number(b === "meeting") - Number(a === "meeting"));
            const b = book && d.slice(0, 7) === month.slice(0, 7) ? book.badge(d, t) : { left: 0, total: 0 };
            return {
              flower: {
                colors: keys.map((k) => flowerColor(k === "gray" ? null : k)),
                off,
              },
              label: [off ? "종일 불가능" : null, ss.length ? `일정 ${ss.length}개` : null, b.total ? (b.left ? `할 일 ${b.left}개 남음` : "할 일 다 함") : null].filter(Boolean).join(", ") || undefined,
              corner: picked?.includes(d) ? <PickedMark /> : b.left ? <TodoDot /> : undefined,
              picked: picked ? picked.includes(d) : undefined,
            };
          }}
        />
      ) : (
        <WeekCalendar selected={selected} setSelected={goToDay} min={minMonth} max={maxDay} events={list} dayOffs={dayOffs} onLegend={() => setLegend(true)} toggle={calendarControls} />
      )}
      {picked ? (
        <div className="pt-2">
          <DayOffBar count={picked.length} saving={saving} onApply={applyPicked} onCancel={stopPicking} />
        </div>
      ) : (
        <PickDaysButton onClick={startPicking} disabled={!events} className="ml-auto flex lg:hidden" />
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
  const dayTitle = (
    <>
      <DatePickTitle
        value={selected}
        min={minMonth}
        max={maxDay}
        onChange={goToDay}
      />
      <p className="text-caption font-normal text-sub">{summary}</p>
    </>
  );
  const timeButtons = (
    <>
      <button
        type="button"
        aria-pressed={isOff}
        disabled={!events}
        onClick={() => toggleDayOff(selected)}
        className={`flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-bold disabled:text-faint ${isOff ? "bg-gray-text text-white" : "bg-fill text-ink"}`}
      >
        {isOff && <Icon name="check" size={14} />}
        종일 불가능
      </button>
      <Button size="sm" onClick={addEvent}>
        <Icon name="plus" size={16} className="text-lime" />
        일정 추가
      </Button>
    </>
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
      ? setMeeting({ event: ev, occurrence: selected, start: ev.start_min, end: ev.end_min, continued: false })
      : setEditor({ mode: "edit", event: ev, occurrence: selected });
  const untimedStrip = untimed.length > 0 && (
    <div className="mb-2 flex flex-wrap gap-1.5" aria-label="시간 없는 일정">
      {untimed.map((ev) => (
        <button
          key={ev.id}
          type="button"
          onClick={() => openUntimed(ev)}
          className={`flex h-9 max-w-full items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ${ev.kind === "meeting" ? "bg-navy text-white" : eventColor(ev.color).chip}`}
        >
          <span className="truncate">{ev.title}</span>
          {ev.kind === "meeting" ? <span className="shrink-0 text-caption text-white/80">· 모임</span> : ev.blocks_day && <span className="shrink-0 text-caption text-gray-text">· 하루 종일 안 돼요</span>}
        </button>
      ))}
    </div>
  );
  const timetable = !events ? (
    <div className="flex flex-col gap-2 pt-2">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-10 w-3/4" />
    </div>
  ) : (
    <>
      {untimedStrip}
      <Timetable
        resetKey={selected}
        focusEvents={pc}
        untimedCount={untimed.length}
        blocks={segs.map(toBlock)}
        routine={routineSegments(settings?.routine, selected)}
        dayOff={isOff}
        selection={selection}
        onSelectionChange={setSelection}
        onEmptyClick={(min) => setEditor({ mode: "new", date: selected, start: min, end: min + 30 })}
        emptyHint="빈칸을 눌러 일정을 추가해보세요."
        nextDay={{
          label: `다음날 ${shortDate(next)}`,
          blocks: segmentsOn(list, next).map(toBlock),
        }}
      />
    </>
  );
  const todoPane = !todoData ? (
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

  const tabs = <DayTabs tab={tab} onChange={setTab} counts={{ time: segs.length + untimed.length, todo: todoLeft }} pc={pc} />;
  const editors = (
    <>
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
            void deleteTodo(converting.todo, converting.date, converting.todo.repeat ? "this" : "all").finally(loadTodos);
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
      <MeetingCard seg={meeting} onClose={() => setMeeting(null)} onRemoved={load} />
      <Modal open={legend} title="캘린더 표시" actions={[]} cancelLabel="닫기" onClose={() => setLegend(false)} description={<Legend />} />
    </>
  );

  if (pc)
    return (
      <div className="mx-auto w-full max-w-6xl px-6 pt-6">
        <CalendarLayout
          calendar={calendar}
          below={below}
          header={
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">{dayTitle}</div>
                {tab === "time" && timeButtons}
              </div>
              {tabs}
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
      {calendar}
      {below}
      <section aria-label="그날" className="flex flex-col gap-3">
        <div>{dayTitle}</div>
        {tabs}
        {tab === "todo" ? (
          todoPane
        ) : !events ? (
          <Skeleton className="h-14 w-full rounded-xl" />
        ) : (
          <DayList
            segs={segs}
            untimed={untimed}
            onOpenUntimed={openUntimed}
            off={isOff}
            onOpen={openSeg}
            onAdd={addEvent}
            onTimetable={() => setPanel(true)}
            onToggleOff={() => toggleDayOff(selected)}
          />
        )}
      </section>
      <DayPanel
        open={panel}
        onClose={() => {
          setPanel(false);
          setSelection(null);
        }}
        header={
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">{dayTitle}</div>
          </div>
        }
        footer={selectionBar ?? <div className="flex justify-end gap-2">{timeButtons}</div>}
      >
        {timetable}
      </DayPanel>
      {editors}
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
  dayOffs,
  onLegend,
  toggle,
}: {
  selected: DateStr;
  setSelected: (d: DateStr) => void;
  /** 넘길 수 있는 첫날·마지막 날 (월 보기와 같음) */
  min: DateStr;
  max: DateStr;
  events: EventRow[];
  dayOffs: DateStr[];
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
      <WeekView start={start} events={events} dayOffs={dayOffs} selected={selected} onSelect={setSelected} />
    </div>
  );
}

function ViewToggle({ view, onChange }: { view: "month" | "week"; onChange: (v: "month" | "week") => void }) {
  return (
    <div role="radiogroup" aria-label="보기" className="mr-1 flex h-8 rounded-full bg-fill p-0.5">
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
    [f([flowerColor("meeting")]), "확정된 모임 (남색)"],
    [f([flowerColor("red")]), "내 일정 (카테고리 색, 기본은 회색)"],
    [f([flowerColor("meeting"), flowerColor("blue"), flowerColor("green")]), "여러 일정이면 꽃잎을 나눠 섞어요"],
    [f([], { today: true }), "오늘 (가운데 라임)"],
    [f([], { selected: true }), "선택한 날"],
    [f([], { off: true }), "종일 불가능"],
    [f([flowerColor("blue")], { off: true }), "종일 불가능인데 일정도 있는 날"],
    [<span key="r" className="size-5 rounded-xs bg-routine shadow-[inset_0_0_0_1px_var(--color-line)]" />, "루틴 시간 (시간표 배경)"],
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
      <p className="mt-1 text-caption font-normal text-sub">날짜를 길게 누르면 종일 불가능으로 바뀌어요. 여러 날은 [여러 날 선택]으로 한 번에 바꿔요.</p>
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
function MeetingCard({ seg, onClose, onRemoved }: { seg: Segment | null; onClose: () => void; onRemoved: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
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
              await deleteEvent(ev, seg.occurrence, "all").catch(() => {});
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
