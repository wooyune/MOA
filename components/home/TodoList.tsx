"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import { useCategories, useDefaultCategoryName } from "@/components/calendar/CategorySheet";
import { flowerColor } from "@/components/calendar/Flower";
import { repeatLabel, type TodoItem } from "@/lib/todos";
import { shortDate } from "@/lib/time";

/** 체크하고 이만큼 뒤에 묶음 맨 아래로 내려가요 */
const SETTLE_MS = 400;

/** 체크 동그라미 + 제목 한 줄. 동그라미(왼쪽 44px) = 체크, 글자 = 열기 */
export function TodoRow({ item, color, onToggle, onOpen, compact }: { item: TodoItem; color: string | null; onToggle: () => void; onOpen?: () => void; compact?: boolean }) {
  const done = !!item.done;
  const c = flowerColor(color);
  const sub = compact ? null : [repeatLabel(item.todo), item.todo.memo?.split("\n")[0]].filter(Boolean).join(" · ");
  return (
    <li className="flex min-h-11 items-stretch">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`${item.todo.title} ${done ? "끝냄" : "남음"}`}
        onClick={onToggle}
        className="flex w-11 shrink-0 items-center justify-center"
      >
        <span className="flex size-[22px] items-center justify-center rounded-full transition-colors" style={done ? { background: c } : { boxShadow: `inset 0 0 0 2px ${c}` }}>
          {done && <Icon name="check" size={14} className="text-white" />}
        </span>
      </button>
      <button type="button" onClick={onOpen} disabled={!onOpen} className="min-w-0 flex-1 py-2.5 pr-3 text-left">
        <span className={`block truncate text-[15px] ${done ? "text-faint line-through" : "text-ink"}`}>{item.todo.title}</span>
        {sub && <span className={`block truncate text-caption font-normal ${done ? "text-faint" : "text-sub"}`}>{sub}</span>}
      </button>
    </li>
  );
}

/** 끝낸 일은 아래로(끝낸 순서), 남은 일은 만든 순서. 방금 체크한 건 잠깐 제자리 */
export function sortItems(list: TodoItem[], settling: Set<string> = new Set()) {
  const isDone = (i: TodoItem) => !!i.done && !settling.has(i.todo.id);
  return [...list].sort((a, b) => {
    const da = isDone(a);
    const db = isDone(b);
    if (da !== db) return da ? 1 : -1;
    if (da && db) return a.done!.done_at.localeCompare(b.done!.done_at);
    return a.todo.created_at.localeCompare(b.todo.created_at);
  });
}

/** 방금 체크한 할 일을 잠깐 제자리에 두는 목록 */
export function useSettling() {
  const [settling, setSettling] = useState<Set<string>>(new Set());
  const hold = (id: string) => {
    setSettling((s) => new Set(s).add(id));
    setTimeout(
      () =>
        setSettling((s) => {
          const n = new Set(s);
          n.delete(id);
          return n;
        }),
      SETTLE_MS,
    );
  };
  return { settling, hold };
}

/**
 * 홈 그날 칸의 [할 일]. 진행 막대 → (오늘만) 지난 할 일 띠 → 카테고리별 묶음 → (PC) 빠른 입력줄
 */
export default function TodoList({
  items,
  overdue,
  onToggle,
  onOpen,
  onAdd,
  onBringOverdue,
  onDismissOverdue,
  quickAdd,
}: {
  items: TodoItem[];
  /** 오늘을 볼 때만: 지난 날에 못 한 할 일 */
  overdue: TodoItem[];
  onToggle: (item: TodoItem) => void;
  onOpen: (item: TodoItem) => void;
  onAdd: () => void;
  onBringOverdue: () => void;
  onDismissOverdue: () => void;
  /** PC: 목록 아래 입력줄에 적고 Enter */
  quickAdd?: (title: string) => Promise<void>;
}) {
  const categories = useCategories();
  const defaultName = useDefaultCategoryName();
  const { settling, hold } = useSettling();
  const [text, setText] = useState("");

  // 체크를 바꿀 때 제자리에 잠깐 둬요
  const toggle = (i: TodoItem) => {
    if (!i.done) hold(i.todo.id);
    onToggle(i);
  };

  const groups = [
    ...(categories ?? []).map((c) => ({
      id: c.id as string | null,
      name: c.name,
      color: c.color,
    })),
    { id: null, name: defaultName, color: null },
  ]
    .map((g) => ({
      ...g,
      items: sortItems(
        items.filter((i) => (categories?.some((c) => c.id === i.todo.category_id) ? i.todo.category_id : null) === g.id),
        settling,
      ),
    }))
    .filter((g) => g.items.length);

  const done = items.filter((i) => i.done).length;
  const from = overdue[0]?.date;
  const to = overdue[overdue.length - 1]?.date;

  return (
    <div className="flex flex-col gap-4 pb-2 pt-1">
      {items.length > 0 && (
        <div className="flex items-center gap-2" aria-label={`할 일 ${items.length}개 중 ${done}개 끝냄`}>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-navy transition-[width] duration-300" style={{ width: `${(done / items.length) * 100}%` }} />
          </div>
          <span className="text-caption font-bold text-sub">
            {done}/{items.length}
          </span>
        </div>
      )}

      {overdue.length > 0 && (
        <div className="flex items-center gap-2 rounded-xl bg-sky-light py-2.5 pl-3.5 pr-1.5">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">지난 할 일 {overdue.length}개</p>
            <p className="truncate text-caption font-normal text-sub">{from === to ? shortDate(from!) : `${shortDate(from!)} ~ ${shortDate(to!)}`}에 못 한 일</p>
          </div>
          <Button size="sm" variant="outline" className="bg-surface" onClick={onBringOverdue}>
            오늘로 가져오기
          </Button>
          <button type="button" aria-label="지난 할 일 닫기" onClick={onDismissOverdue} className="flex size-9 items-center justify-center text-sub">
            <Icon name="close" size={18} />
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-5 py-7 text-center">
          <p className="text-sm font-bold">이날 할 일이 없어요</p>
          <p className="text-caption font-normal text-sub">할 일을 넣으면 캘린더 꽃 위에 남은 개수가 보여요</p>
          <button type="button" onClick={onAdd} className="mt-1 flex h-9 items-center gap-1 rounded-full bg-lime px-4 text-[13px] font-bold">
            <Icon name="plus" size={16} />할 일 추가
          </button>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.id ?? "none"} aria-label={g.name}>
            <h3 className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold">
              <span className="size-2 rounded-full" style={{ background: flowerColor(g.color) }} />
              {g.name}
              <span className="font-semibold text-sub">
                {g.items.filter((i) => i.done).length}/{g.items.length}
              </span>
            </h3>
            <ul className="divide-y divide-line rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
              {g.items.map((i) => (
                <TodoRow key={i.todo.id} item={i} color={g.color} onToggle={() => toggle(i)} onOpen={() => onOpen(i)} />
              ))}
            </ul>
          </section>
        ))
      )}

      {quickAdd && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const v = text.trim();
            if (!v) return;
            setText("");
            await quickAdd(v).catch(() => setText(v));
          }}
          className="flex h-12 items-center gap-3 rounded-xl px-3 shadow-[inset_0_0_0_1.5px_var(--color-border)] focus-within:shadow-[inset_0_0_0_2px_var(--color-navy)]"
        >
          <span aria-hidden className="size-[22px] shrink-0 rounded-full shadow-[inset_0_0_0_2px_var(--color-border)]" />
          <input
            value={text}
            maxLength={40}
            onChange={(e) => setText(e.target.value)}
            placeholder="할 일을 적고 Enter"
            aria-label="할 일 빠르게 추가"
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
          />
        </form>
      )}
    </div>
  );
}
