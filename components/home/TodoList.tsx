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
 * 홈 그날 칸의 [할 일]. 진행 막대 → (오늘만) 지난 할 일 띠 → 카테고리 묶음(전부, 빈 것도).
 * 묶음 이름 옆 [+]를 누르면 그 묶음 맨 아래에 입력줄이 열리고, 적고 Enter로 바로 추가(계속 이어서 적을 수 있음).
 * 반복·메모·날짜는 추가한 할 일을 눌러 시트에서 정해요.
 */
export default function TodoList({
  items,
  overdue,
  onToggle,
  onOpen,
  onBringOverdue,
  onDismissOverdue,
  onQuickAdd,
  onStartAdd,
}: {
  items: TodoItem[];
  /** 오늘을 볼 때만: 지난 날에 못 한 할 일 */
  overdue: TodoItem[];
  onToggle: (item: TodoItem) => void;
  onOpen: (item: TodoItem) => void;
  onBringOverdue: () => void;
  onDismissOverdue: () => void;
  /** 묶음 입력줄에서 Enter */
  onQuickAdd: (title: string, categoryId: string | null) => Promise<void>;
  /** 입력줄을 열 때 (모바일은 시트를 전체로 올려 키보드에 안 가리게) */
  onStartAdd?: () => void;
}) {
  const categories = useCategories();
  const defaultName = useDefaultCategoryName();
  const { settling, hold } = useSettling();
  /** 입력줄이 열린 묶음 ("none" = 기본) */
  const [adding, setAdding] = useState<string | null>(null);

  // 체크를 바꿀 때 제자리에 잠깐 둬요
  const toggle = (i: TodoItem) => {
    if (!i.done) hold(i.todo.id);
    onToggle(i);
  };

  const groups = [...(categories ?? []).map((c) => ({ id: c.id as string | null, name: c.name, color: c.color })), { id: null, name: defaultName, color: null }].map((g) => ({
    ...g,
    items: sortItems(
      items.filter((i) => (categories?.some((c) => c.id === i.todo.category_id) ? i.todo.category_id : null) === g.id),
      settling,
    ),
  }));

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

      {groups.map((g) => {
        const key = g.id ?? "none";
        const open = adding === key;
        return (
          <section key={key} aria-label={g.name}>
            <h3 className="flex items-center gap-1.5 text-[13px] font-bold">
              <span className="size-2 rounded-full" style={{ background: flowerColor(g.color) }} />
              {g.name}
              {g.items.length > 0 && (
                <span className="font-semibold text-sub">
                  {g.items.filter((i) => i.done).length}/{g.items.length}
                </span>
              )}
              <button
                type="button"
                aria-label={`${g.name}에 할 일 추가`}
                onClick={() => {
                  setAdding(key);
                  onStartAdd?.();
                }}
                className="-my-2 flex size-11 items-center justify-center"
              >
                <span className="flex size-6 items-center justify-center rounded-full bg-fill text-ink">
                  <Icon name="plus" size={16} />
                </span>
              </button>
            </h3>
            {(g.items.length > 0 || open) && (
              <ul className="mt-0.5 divide-y divide-line rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
                {g.items.map((i) => (
                  <TodoRow key={i.todo.id} item={i} color={g.color} onToggle={() => toggle(i)} onOpen={() => onOpen(i)} />
                ))}
                {open && <AddLine color={g.color} onAdd={(t) => onQuickAdd(t, g.id)} onClose={() => setAdding(null)} />}
              </ul>
            )}
          </section>
        );
      })}

      {items.length === 0 && <p className="text-center text-caption font-normal text-sub">카테고리 옆 + 를 눌러 이날 할 일을 적어 보세요</p>}
    </div>
  );
}

/** 묶음 안 입력줄. Enter = 추가하고 다음 줄 이어 쓰기, 비운 채로 벗어나거나 Esc = 닫기, 글자가 있는 채로 벗어나면 추가하고 닫기 */
function AddLine({ color, onAdd, onClose }: { color: string | null; onAdd: (title: string) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState("");
  const submit = async (close: boolean) => {
    const v = text.trim();
    if (v) {
      setText("");
      await onAdd(v).catch(() => setText(v));
    }
    if (close) onClose();
  };
  return (
    <li className="flex min-h-11 items-center">
      <span className="flex w-11 shrink-0 items-center justify-center">
        <span aria-hidden className="size-[22px] rounded-full" style={{ boxShadow: `inset 0 0 0 2px ${flowerColor(color)}`, opacity: 0.5 }} />
      </span>
      <input
        autoFocus
        value={text}
        maxLength={40}
        enterKeyHint="done"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            void submit(!text.trim());
          } else if (e.key === "Escape") onClose();
        }}
        onBlur={() => void submit(true)}
        placeholder="할 일을 적고 Enter"
        aria-label="새 할 일"
        className="min-w-0 flex-1 bg-transparent py-2.5 pr-3 text-[15px] outline-none placeholder:text-faint"
      />
    </li>
  );
}
