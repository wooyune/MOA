"use client";

import { sb } from "@/lib/supabase/client";
import { addDays, weekday, WEEKDAYS, type DateStr } from "@/lib/time";

/** 할 일 반복: 매일 / 평일 / 매주(date의 요일) */
export type TodoRepeat = "daily" | "weekdays" | "weekly";

export type Todo = {
  id: string;
  title: string;
  date: DateStr;
  category_id: string | null;
  memo: string | null;
  repeat: TodoRepeat | null;
  repeat_until: DateStr | null;
  skips: DateStr[];
  created_at: string;
};

export type TodoCheck = { todo_id: string; date: DateStr; done_at: string };

export type TodoItem = { todo: Todo; date: DateStr; done: TodoCheck | null };

export type TodoDraft = {
  title: string;
  date: DateStr;
  category_id: string | null;
  memo: string | null;
  repeat: TodoRepeat | null;
};

const COLS = "id,title,date,category_id,memo,repeat,repeat_until,skips,created_at";

/** 지난 할 일을 찾아보는 기간 (오늘 빼고 며칠 전까지) */
export const OVERDUE_DAYS = 7;

export function repeatLabel(t: Pick<Todo, "repeat" | "date">) {
  if (t.repeat === "daily") return "매일 반복";
  if (t.repeat === "weekdays") return "평일 반복";
  if (t.repeat === "weekly") return `매주 ${WEEKDAYS[weekday(t.date)]}요일`;
  return null;
}

/** 이 할 일이 그날 있는지 */
export function occursOn(t: Todo, d: DateStr) {
  if (t.skips?.includes(d)) return false;
  if (!t.repeat) return d === t.date;
  if (d < t.date) return false;
  if (t.repeat_until && d > t.repeat_until) return false;
  if (t.repeat === "daily") return true;
  if (t.repeat === "weekdays") return weekday(d) >= 1 && weekday(d) <= 5;
  return weekday(d) === weekday(t.date);
}

const key = (id: string, d: DateStr) => `${id}|${d}`;

export class TodoBook {
  private checks: Map<string, TodoCheck>;
  constructor(
    public todos: Todo[],
    checks: TodoCheck[],
  ) {
    this.checks = new Map(checks.map((c) => [key(c.todo_id, c.date), c]));
  }
  itemsOn(d: DateStr): TodoItem[] {
    return this.todos.filter((t) => occursOn(t, d)).map((t) => ({ todo: t, date: d, done: this.checks.get(key(t.id, d)) ?? null }));
  }
  /**
   * 홈 꽃 알약에 쓰는 개수. 반복 할 일은 오늘만 셉니다(미래 날마다 알약이 붙지 않게).
   * left = 남은 수, total = 전체. total이 0이면 표시 없음
   */
  badge(d: DateStr, today: DateStr) {
    const list = this.itemsOn(d).filter((i) => !i.todo.repeat || d === today);
    return { left: list.filter((i) => !i.done).length, total: list.length };
  }
  /** 지난 며칠 동안 못 한 할 일 (반복 할 일은 빼요: 다음 날 또 생기니까) */
  overdue(today: DateStr): TodoItem[] {
    const from = addDays(today, -OVERDUE_DAYS);
    return this.todos
      .filter((t) => !t.repeat && t.date >= from && t.date < today && !t.skips?.includes(t.date) && !this.checks.has(key(t.id, t.date)))
      .map((t) => ({ todo: t, date: t.date, done: null }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
}

async function uid() {
  const { data } = await sb().auth.getUser();
  if (!data.user) throw new Error("로그인이 필요해요");
  return data.user.id;
}

export async function fetchTodos(today: DateStr): Promise<{ todos: Todo[]; checks: TodoCheck[] }> {
  const me = await uid();
  const [t, c] = await Promise.all([
    sb().from("todos").select(COLS).eq("user_id", me),
    // 체크 기록은 꽃 캘린더가 넘길 수 있는 1년 전부터
    sb().from("todo_checks").select("todo_id,date,done_at").eq("user_id", me).gte("date", addDays(today, -400)),
  ]);
  if (t.error) throw t.error;
  if (c.error) throw c.error;
  return { todos: (t.data ?? []) as Todo[], checks: (c.data ?? []) as TodoCheck[] };
}

export async function createTodo(d: TodoDraft) {
  const { error } = await sb().from("todos").insert(d);
  if (error) throw error;
}

export async function updateTodo(id: string, patch: Partial<Todo>) {
  const { error } = await sb().from("todos").update(patch).eq("id", id);
  if (error) throw error;
}

/** 지우기. 반복 할 일은 "이 날만"(this) / "이후 전부"(after) */
export async function deleteTodo(t: Todo, d: DateStr, scope: "all" | "this" | "after") {
  if (scope === "this") return updateTodo(t.id, { skips: [...(t.skips ?? []), d] });
  if (scope === "after" && d > t.date) return updateTodo(t.id, { repeat_until: addDays(d, -1) });
  const { error } = await sb().from("todos").delete().eq("id", t.id);
  if (error) throw error;
}

export async function setTodoDone(todoId: string, d: DateStr, on: boolean) {
  const { error } = on
    ? await sb().from("todo_checks").upsert({ todo_id: todoId, date: d })
    : await sb().from("todo_checks").delete().eq("todo_id", todoId).eq("date", d);
  if (error) throw error;
}

/** 지난 할 일을 오늘로 (반복 아닌 것만) */
export async function moveTodos(ids: string[], d: DateStr) {
  if (!ids.length) return;
  const { error } = await sb().from("todos").update({ date: d }).in("id", ids);
  if (error) throw error;
}
