"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
import type { SheetSnap } from "@/components/calendar/BottomSheet";
import { useCategories } from "@/components/calendar/CategorySheet";
import TodoEditor, { type TodoTarget } from "./TodoEditor";
import TodoList, { sortItems, TodoRow, useSettling } from "./TodoList";
import { deleteEvent, errorText, fetchDayOffs, fetchMyEvents, setDayOff } from "@/lib/data";
import { createTodo, deleteTodo, fetchTodos, moveTodos, setTodoDone, TodoBook, type Todo, type TodoCheck, type TodoItem } from "@/lib/todos";
import { routineSegments, segmentsOn, type EventRow, type Segment } from "@/lib/schedule";
import { useSession } from "@/lib/session";
import { useIsPC, useIsShort } from "@/lib/useMedia";
import { addDays, addMonths, dateLabel, dday, durationLabel, endLabel, hhmm, monthStart, parseDate, rangeLabel, shortDate, today, weekStart, type DateStr } from "@/lib/time";

/** "토익"을 / "과제"를 */
const eulReul = (w: string) => {
  const c = w.trim().charCodeAt(w.trim().length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? "을" : "를";
};
const OVERDUE_KEY = "moa:overdue-hidden";
const TODO_CAT_KEY = "moa:todo-cat";

/** H-01 홈: 큰 월 캘린더 + 다가오는 모임 + 오늘 할 일 + 그날 칸([시간표 | 할 일], 모바일 바텀시트, PC 나란히) */
export default function HomeView() {
  const t = today();
  const toast = useToast();
  const short = useIsShort();
  const pc = useIsPC();
  const categories = useCategories();
  const { settings } = useSession();
  const [month, setMonth] = useState(monthStart(t));
  const [view, setView] = useState<"month" | "week">("month");
  const [selected, setSelected] = useState<DateStr>(t);
  const [snap, setSnap] = useState<SheetSnap>("collapsed");
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [dayOffs, setDayOffs] = useState<DateStr[]>([]);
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
  const card = useSettling();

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
          setDayOffs((d) => (on ? d.filter((x) => x !== date) : [...d, date]));
          await setDayOff(date, !on).catch(() => {});
        },
      });
    } catch {
      setDayOffs((d) => (on ? d.filter((x) => x !== date) : [...d, date]));
      toast("저장하지 못했어요. 다시 시도해주세요.");
    }
  };

  // 할 일
  const book = useMemo(() => (todoData ? new TodoBook(todoData.todos, todoData.checks) : null), [todoData]);
  const catColor = (id: string | null) => categories?.find((c) => c.id === id)?.color ?? null;
  const dayItems = book?.itemsOn(selected) ?? [];
  const todayItems = useMemo(() => book?.itemsOn(t) ?? [], [book, t]);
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
  const quickAdd = async (title: string) => {
    const last = localStorage.getItem(TODO_CAT_KEY);
    const cat = categories?.some((c) => c.id === last) ? last : null;
    try {
      await createTodo({
        title,
        date: selected,
        category_id: cat,
        memo: null,
        repeat: null,
      });
      void loadTodos();
    } catch (e) {
      toast(errorText(e));
      throw e;
    }
  };
  const openTodos = () => {
    setSelected(t);
    setMonth(monthStart(t));
    setTab("todo");
    if (snap === "collapsed") setSnap("middle");
  };

  // 다가오는 확정 모임
  const [nowMs] = useState(() => Date.now());
  const upcoming = useMemo(() => {
    const out: { ev: EventRow; date: DateStr }[] = [];
    for (const ev of list) {
      if (ev.kind !== "meeting") continue;
      const endAt = parseDate(ev.date);
      endAt.setMinutes(ev.end_min);
      if (endAt.getTime() > nowMs) out.push({ ev, date: ev.date });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.ev.start_min - b.ev.start_min);
  }, [list, nowMs]);

  const segs = segmentsOn(list, selected);
  const isOff = dayOffs.includes(selected);
  const meetings = segs.filter((s) => s.event.kind === "meeting").length;
  const mine = segs.length - meetings;
  const todoLeft = dayItems.filter((i) => !i.done).length;
  const todoPart = dayItems.length ? (todoLeft ? `할 일 ${todoLeft}개 남음` : "할 일 다 함") : null;
  const summary = isOff
    ? [selected === t ? "오늘" : null, "하루 종일 불가능", todoPart].filter(Boolean).join(" · ")
    : [selected === t ? "오늘" : null, meetings ? `모임 ${meetings}개` : null, mine ? `${meetings ? "내 " : ""}일정 ${mine}개` : null, todoPart || (meetings + mine ? null : "일정 없음")]
        .filter(Boolean)
        .join(" · ");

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
    onClick: () => (s.event.kind === "meeting" ? setMeeting(s) : setEditor({ mode: "edit", event: s.event, occurrence: s.occurrence })),
  });

  const next = addDays(selected, 1);

  const calendar = (
    <div>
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
            if (snap === "collapsed") setSnap("middle");
          }}
          onLongPress={toggleDayOff}
          onToday={() => {
            setMonth(monthStart(t));
            setSelected(t);
          }}
          titleAside={<LegendButton onClick={() => setLegend(true)} />}
          controls={<ViewToggle view={view} onChange={setView} />}
          look={(d) => {
            if (!events) return { flower: { colors: [] } };
            const off = dayOffs.includes(d);
            const ss = segmentsOn(list, d);
            // 꽃 색: 확정 모임(남색) 먼저, 그다음 카테고리 색을 나온 순서대로 (같은 색은 한 번만)
            const keys = [...new Set(ss.map((s) => (s.event.kind === "meeting" ? "meeting" : (s.event.color ?? "gray"))))].sort((a, b) => Number(b === "meeting") - Number(a === "meeting"));
            const b = book && d.slice(0, 7) === month.slice(0, 7) ? book.badge(d, t) : { left: 0, total: 0 };
            return {
              flower: {
                colors: keys.map((k) => flowerColor(k === "gray" ? null : k)),
                off,
              },
              label: [off ? "종일 불가능" : ss.length ? `일정 ${ss.length}개` : null, b.total ? (b.left ? `할 일 ${b.left}개 남음` : "할 일 다 함") : null].filter(Boolean).join(", ") || undefined,
              corner: b.total ? <TodoBadge left={b.left} /> : undefined,
            };
          }}
        />
      ) : (
        <WeekCalendar selected={selected} setSelected={setSelected} events={list} dayOffs={dayOffs} onLegend={() => setLegend(true)} toggle={<ViewToggle view={view} onChange={setView} />} />
      )}
    </div>
  );

  // 오늘 할 일: 남은 것만 (방금 체크한 건 잠깐 남겨 둠). 없으면 칸을 숨겨요
  const todayShown = sortItems(
    todayItems.filter((i) => !i.done || card.settling.has(i.todo.id)),
    card.settling,
  ).slice(0, pc ? 5 : short ? 1 : 3);
  const todayDone = todayItems.filter((i) => i.done).length;
  const todayCard = todayItems.length > 0 && (
    <section aria-label="오늘 할 일">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-body font-bold">
          오늘 할 일{" "}
          <span className="text-sub">
            · {todayDone}/{todayItems.length}
          </span>
        </h2>
        <button type="button" onClick={openTodos} className="-mr-1 flex min-h-9 items-center px-1 text-caption font-semibold text-sub">
          할 일 보기 ›
        </button>
      </div>
      {todayShown.length === 0 ? (
        <p className="flex h-11 items-center gap-2 rounded-xl bg-surface px-3.5 text-sm font-semibold shadow-[0_0_0_1px_var(--color-line)]">
          <span className="flex size-5 items-center justify-center rounded-full bg-navy text-lime">
            <Icon name="check" size={13} />
          </span>
          오늘 할 일을 다 했어요
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
          {todayShown.map((i) => (
            <TodoRow
              key={i.todo.id}
              compact
              item={i}
              color={catColor(i.todo.category_id)}
              onToggle={() => {
                if (!i.done) card.hold(i.todo.id);
                void toggleTodo(i);
              }}
              onOpen={() =>
                setTodoEditor({
                  mode: "edit",
                  todo: i.todo,
                  occurrence: i.date,
                })
              }
            />
          ))}
        </ul>
      )}
    </section>
  );

  const below = (
    <>
      <section aria-label="다가오는 모임">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-body font-bold">다가오는 모임</h2>
          {upcoming.length > 0 && (
            <Link href="/rooms" className="text-caption font-semibold text-sub">
              {short && upcoming.length > 1 ? `외 ${upcoming.length - 1}개 보기` : "모두 보기"}
            </Link>
          )}
        </div>
        {failed ? (
          <div className="flex flex-col items-center gap-2 rounded-xl bg-surface p-5 text-center shadow-[0_0_0_1px_var(--color-line)]">
            <p className="text-body font-bold">일정을 불러오지 못했어요</p>
            <p className="text-caption font-normal text-sub">인터넷 연결을 확인하고 다시 시도해 주세요</p>
            <Button size="sm" variant="soft" onClick={load}>
              다시 시도
            </Button>
          </div>
        ) : !events ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: short ? 1 : 3 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        ) : upcoming.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border p-5">
            <p className="text-sm font-bold">다가오는 모임이 없어요</p>
            <Link href="/rooms/new" className="flex h-9 items-center rounded-full bg-lime px-4 text-[13px] font-bold">
              모임 만들기
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {upcoming.slice(0, short ? 1 : 3).map(({ ev, date }) => (
              <li key={ev.id}>
                <button
                  type="button"
                  onClick={() =>
                    setMeeting({
                      event: ev,
                      occurrence: date,
                      start: ev.start_min,
                      end: ev.end_min,
                      continued: false,
                    })
                  }
                  className="flex w-full items-center gap-3 rounded-xl bg-surface px-3.5 py-2.5 text-left shadow-[0_0_0_1px_var(--color-line)]"
                >
                  <Badge tone="dday">{dday(date)}</Badge>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{ev.title}</span>
                    <span className="block text-caption font-normal text-sub">
                      {shortDate(date)} {hhmm(ev.start_min)}
                    </span>
                  </span>
                  <MiniAvatars names={ev.meeting?.members.map((m) => m.name) ?? []} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {todayCard}
    </>
  );

  const header = (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <DatePickTitle
            value={selected}
            min={minMonth}
            max={addDays(addMonths(maxMonth, 1), -1)}
            onChange={(d) => {
              setSelected(d);
              setMonth(monthStart(d));
            }}
          />
          <p className="text-caption font-normal text-sub">{summary}</p>
        </div>
        {tab === "todo" ? (
          <Button size="sm" onClick={() => setTodoEditor({ mode: "new", date: selected })}>
            <Icon name="plus" size={16} className="text-lime" />할 일 추가
          </Button>
        ) : (
          <>
            <button
              type="button"
              aria-pressed={isOff}
              disabled={!events}
              onClick={() => toggleDayOff(selected)}
              className={`flex h-9 items-center gap-1 rounded-full px-3 text-[13px] font-bold disabled:text-faint ${isOff ? "bg-gray-text text-white" : "bg-fill text-ink"}`}
            >
              {isOff && <Icon name="check" size={14} />}
              종일 불가능
            </button>
            <Button
              size="sm"
              onClick={() =>
                setEditor({
                  mode: "new",
                  date: selected,
                  start: 19 * 60,
                  end: 19 * 60 + 60,
                })
              }
            >
              <Icon name="plus" size={16} className="text-lime" />
              일정 추가
            </Button>
          </>
        )}
      </div>
      <DayTabs tab={tab} onChange={setTab} left={todoLeft} />
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-2 md:px-6 md:pt-6">
      <CalendarLayout
        calendar={calendar}
        below={below}
        header={header}
        collapsedHeight={short ? 196 : 224}
        snap={selection ? "full" : snap}
        onSnapChange={setSnap}
        footer={
          selection ? (
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setSelection(null)}>
                취소
              </Button>
              <Button
                block
                onClick={() => {
                  setEditor({
                    mode: "new",
                    date: selected,
                    start: selection.start,
                    end: selection.end,
                  });
                  setSelection(null);
                }}
              >
                {rangeLabel(selection.start, selection.end)} 일정 추가
              </Button>
            </div>
          ) : undefined
        }
      >
        {tab === "todo" ? (
          !todoData ? (
            <div className="flex flex-col gap-2 pt-2">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-3/4" />
            </div>
          ) : (
            <TodoList
              items={dayItems}
              overdue={overdue}
              onToggle={toggleTodo}
              onOpen={(i) =>
                setTodoEditor({
                  mode: "edit",
                  todo: i.todo,
                  occurrence: i.date,
                })
              }
              onAdd={() => setTodoEditor({ mode: "new", date: selected })}
              onBringOverdue={bringOverdue}
              onDismissOverdue={hideOverdue}
              quickAdd={pc ? quickAdd : undefined}
            />
          )
        ) : !events ? (
          <div className="flex flex-col gap-2 pt-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-10 w-3/4" />
          </div>
        ) : (
          <Timetable
            resetKey={selected}
            blocks={isOff ? [] : segs.map(toBlock)}
            routine={routineSegments(settings?.routine, selected)}
            dayOff={isOff}
            selection={selection}
            onSelectionChange={setSelection}
            onEmptyClick={(min) =>
              setEditor({
                mode: "new",
                date: selected,
                start: min,
                end: min + 30,
              })
            }
            emptyHint="빈칸을 눌러 일정을 추가해보세요."
            nextDay={{
              label: `다음날 ${shortDate(next)}`,
              blocks: segmentsOn(list, next).map(toBlock),
            }}
          />
        )}
      </CalendarLayout>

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
    </div>
  );
}

/** 그날 칸 전환: [시간표 | 할 일] */
function DayTabs({ tab, onChange, left }: { tab: "time" | "todo"; onChange: (t: "time" | "todo") => void; left: number }) {
  return (
    <div role="tablist" aria-label="그날 보기" className="flex h-11 rounded-full bg-fill p-1">
      {(["time", "todo"] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={tab === v}
          onClick={() => onChange(v)}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] font-bold ${tab === v ? "bg-surface text-ink shadow-[0_1px_2px_rgba(31,42,68,0.15)]" : "text-sub"}`}
        >
          {v === "time" ? "시간표" : "할 일"}
          {v === "todo" && left > 0 && <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-navy px-1 text-[11px] text-white">{left}</span>}
        </button>
      ))}
    </div>
  );
}

/** 꽃 오른쪽 위: 남은 할 일 수(흰 알약) / 다 끝낸 날(남색 + 라임 체크) */
function TodoBadge({ left }: { left: number }) {
  return left ? (
    <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-surface px-1 text-[10px] font-bold leading-none text-ink shadow-[0_0_0_1px_var(--color-border)]">
      {left > 9 ? "9+" : left}
    </span>
  ) : (
    <span className="flex size-4 items-center justify-center rounded-full bg-navy text-lime">
      <Icon name="check" size={11} />
    </span>
  );
}

function WeekCalendar({
  selected,
  setSelected,
  events,
  dayOffs,
  onLegend,
  toggle,
}: {
  selected: DateStr;
  setSelected: (d: DateStr) => void;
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
          <button type="button" aria-label="이전 주" onClick={() => setSelected(addDays(selected, -7))} className="flex size-9 items-center justify-center">
            <Icon name="back" size={20} />
          </button>
          <button type="button" aria-label="다음 주" onClick={() => setSelected(addDays(selected, 7))} className="flex size-9 items-center justify-center">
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
    [<span key="r" className="size-5 rounded-xs bg-routine shadow-[inset_0_0_0_1px_var(--color-line)]" />, "루틴 시간 (시간표 배경)"],
    [<TodoBadge key="t" left={3} />, "남은 할 일 수 (반복 할 일은 오늘만 세요)"],
    [<TodoBadge key="d" left={0} />, "그날 할 일을 다 했어요"],
  ];
  return (
    <div className="flex flex-col gap-2.5 pt-1 text-sm text-ink">
      {rows.map(([icon, label]) => (
        <div key={label} className="flex items-center gap-3">
          <span className="flex w-6 justify-center">{icon}</span>
          {label}
        </div>
      ))}
      <p className="mt-1 text-caption font-normal text-sub">날짜를 길게 누르면 종일 불가능으로 바뀌어요.</p>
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
            {dateLabel(seg.occurrence)} {hhmm(ev.start_min)} ~ {endLabel(ev.end_min, { short: true })}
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
