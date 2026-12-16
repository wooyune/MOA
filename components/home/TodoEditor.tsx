"use client";

import { useState } from "react";
import Badge from "@/components/common/Badge";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import CategorySheet, { FlowerDot, useCategories, useDefaultCategoryName } from "@/components/calendar/CategorySheet";
import MiniCalendar from "@/components/calendar/MiniCalendar";
import { errorText } from "@/lib/data";
import { createTodo, deleteTodo, updateTodo, type Todo, type TodoDraft, type TodoRepeat } from "@/lib/todos";
import { addDays, dateLabel, today, weekday, WEEKDAYS, type DateStr } from "@/lib/time";

export type TodoTarget = { mode: "new"; date: DateStr } | { mode: "edit"; todo: Todo; occurrence: DateStr };

/**
 * 할 일 추가·수정 시트. 수정일 때는 위에 [내일로 미루기](반복 아닌 것) · [일정으로 만들기], 아래에 삭제.
 * 반복 할 일을 고치면 전부 바뀌고, 지울 때만 "이 날만 / 이후 전부"를 골라요.
 */
export default function TodoEditor({
  target,
  onClose,
  onSaved,
  onMakeEvent,
}: {
  target: TodoTarget | null;
  onClose: () => void;
  onSaved: () => void;
  /** 시간을 넣어 캘린더 일정으로 (저장되면 할 일은 지워요) */
  onMakeEvent: (todo: Todo, date: DateStr) => void;
}) {
  if (!target) return null;
  return <Editor key={target.mode === "edit" ? target.todo.id + target.occurrence : target.date} target={target} onClose={onClose} onSaved={onSaved} onMakeEvent={onMakeEvent} />;
}

function Editor({ target, onClose, onSaved, onMakeEvent }: { target: TodoTarget; onClose: () => void; onSaved: () => void; onMakeEvent: (todo: Todo, date: DateStr) => void }) {
  const toast = useToast();
  const t = today();
  const todo = target.mode === "edit" ? target.todo : null;
  const occurrence = target.mode === "edit" ? target.occurrence : target.date;
  const repeating = !!todo?.repeat;
  const [title, setTitle] = useState(todo?.title ?? "");
  const [memo, setMemo] = useState(todo?.memo ?? "");
  const [date, setDate] = useState<DateStr>(todo?.date ?? occurrence);
  const [repeat, setRepeat] = useState<TodoRepeat | null>(todo?.repeat ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(todo?.category_id ?? null);
  const [showDate, setShowDate] = useState(false);
  const [manage, setManage] = useState(false);
  const [titleErr, setTitleErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<"leave" | "delete" | "deleteOne" | null>(null);
  const categories = useCategories();
  const defaultName = useDefaultCategoryName();

  const draft = (): TodoDraft => ({
    title: title.trim(),
    date,
    category_id: categoryId,
    memo: memo.trim() || null,
    repeat,
  });
  const [initial] = useState(() => JSON.stringify(draft()));
  const dirty = JSON.stringify(draft()) !== initial;
  const tryClose = () => {
    if (busy || ask || manage) return;
    if (dirty) setAsk("leave");
    else onClose();
  };

  const run = async (fn: () => Promise<void>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toast(msg);
      onSaved();
      onClose();
    } catch (e) {
      toast(errorText(e));
      setBusy(false);
    }
  };

  const save = () => {
    if (!title.trim()) {
      setTitleErr(true);
      return;
    }
    localStorage.setItem("moa:todo-cat", categoryId ?? ""); // PC 빠른 입력줄이 마지막 카테고리를 씀
    run(
      async () => {
        if (todo) await updateTodo(todo.id, draft());
        else await createTodo(draft());
      },
      todo ? "할 일을 저장했어요" : "할 일을 추가했어요",
    );
  };

  const remove = (scope: "all" | "this" | "after") =>
    run(async () => {
      if (todo) await deleteTodo(todo, occurrence, scope);
    }, "할 일을 삭제했어요");

  const dateChips: { label: string; on: boolean; pick: () => void }[] = [
    {
      label: "오늘",
      on: date === t && !showDate,
      pick: () => (setDate(t), setShowDate(false)),
    },
    {
      label: "내일",
      on: date === addDays(t, 1) && !showDate,
      pick: () => (setDate(addDays(t, 1)), setShowDate(false)),
    },
    {
      label: date !== t && date !== addDays(t, 1) ? dateLabel(date) : "날짜 고르기",
      on: showDate || (date !== t && date !== addDays(t, 1)),
      pick: () => setShowDate((v) => !v),
    },
  ];
  const repeats: { key: TodoRepeat | null; label: string }[] = [
    { key: null, label: "안 함" },
    { key: "daily", label: "매일" },
    { key: "weekdays", label: "평일" },
    { key: "weekly", label: `매주 ${WEEKDAYS[weekday(date)]}` },
  ];

  return (
    <>
      <Sheet
        open
        onClose={tryClose}
        title={todo ? "할 일" : "할 일 추가"}
        aside={repeating ? <Badge tone="talking">반복</Badge> : undefined}
        footer={
          <div className="flex gap-2">
            {todo && (
              <button
                type="button"
                aria-label="삭제"
                onClick={() => setAsk(repeating ? "delete" : "deleteOne")}
                className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-fill text-danger-text"
              >
                <Icon name="trash" size={20} />
              </button>
            )}
            <Button variant="ghost" block onClick={onClose}>
              취소
            </Button>
            <Button block loading={busy} onClick={save} className={!title.trim() ? "opacity-60" : ""}>
              {todo ? "저장" : "추가"}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-5 pt-1">
          {todo && (
            <div className="flex gap-2">
              {!repeating && (
                <Button variant="soft" block disabled={busy} onClick={() => run(() => updateTodo(todo.id, { date: addDays(todo.date, 1) }), `${dateLabel(addDays(todo.date, 1))}로 미뤘어요`)}>
                  내일로 미루기
                </Button>
              )}
              <Button variant="outline" block disabled={busy} onClick={() => onMakeEvent(todo, occurrence)}>
                일정으로 만들기
              </Button>
            </div>
          )}

          <TextField
            label="제목"
            value={title}
            maxLength={40}
            showCount
            autoFocus={!todo}
            placeholder="예: 과제 제출, 롤 조합 정리"
            onChange={(e) => {
              setTitle(e.target.value);
              setTitleErr(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) save();
            }}
            error={titleErr ? "할 일을 적어 주세요" : undefined}
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">카테고리</span>
            <div role="radiogroup" aria-label="카테고리" className="flex flex-wrap gap-1.5">
              {[
                {
                  id: null as string | null,
                  name: defaultName,
                  color: null as string | null,
                },
                ...(categories ?? []),
              ].map((c) => {
                const on = categoryId === c.id;
                return (
                  <button
                    key={c.id ?? "none"}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setCategoryId(c.id)}
                    className={`flex h-11 items-center gap-1.5 rounded-full pl-3 pr-3.5 text-[13px] font-semibold ${on ? "bg-surface text-ink shadow-[inset_0_0_0_2px_var(--color-ink)]" : "bg-fill text-ink"}`}
                  >
                    <FlowerDot color={c.color} />
                    {c.name}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setManage(true)}
                className="flex h-11 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-navy shadow-[inset_0_0_0_1.5px_var(--color-border)]"
              >
                <Icon name="plus" size={16} /> 카테고리 관리
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">{repeat ? "시작하는 날" : "날짜"}</span>
            <div className="flex flex-wrap gap-1.5">
              {dateChips.map((c) => (
                <button key={c.label} type="button" aria-pressed={c.on} onClick={c.pick} className={`h-11 rounded-full px-4 text-[13px] font-semibold ${c.on ? "bg-navy text-white" : "bg-fill"}`}>
                  {c.label}
                </button>
              ))}
            </div>
            {showDate && (
              <div className="rounded-xl bg-cream p-3">
                <MiniCalendar
                  value={date}
                  onChange={(d) => {
                    setDate(d);
                    setShowDate(false);
                  }}
                />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">반복</span>
            <div className="flex flex-wrap gap-1.5">
              {repeats.map((r) => (
                <button
                  key={r.key ?? "none"}
                  type="button"
                  aria-pressed={repeat === r.key}
                  onClick={() => setRepeat(r.key)}
                  className={`h-11 rounded-full px-4 text-[13px] font-semibold ${repeat === r.key ? "bg-navy text-white" : "bg-fill"}`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            {repeat && <p className="text-caption font-normal text-sub">반복 할 일은 그날 못 해도 다음 날로 넘어가지 않고, 날마다 새로 생겨요.</p>}
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">
              메모 <span className="font-normal text-sub">(선택 · 나만 봐요)</span>
            </span>
            <textarea
              value={memo}
              maxLength={200}
              rows={2}
              placeholder="예: 23:59까지, 준비물"
              onChange={(e) => setMemo(e.target.value)}
              className="min-h-[72px] resize-none rounded-lg bg-surface px-4 py-3 text-base leading-normal text-ink outline-none shadow-[inset_0_0_0_1.5px_var(--color-border)] placeholder:text-faint focus:shadow-[inset_0_0_0_2px_var(--color-navy)]"
            />
          </label>
        </div>
      </Sheet>

      {manage && <CategorySheet z="z-[60]" onClose={() => setManage(false)} />}
      <Modal
        open={ask === "leave"}
        title={todo ? "고친 내용을 버릴까요?" : "쓰던 할 일을 그만둘까요?"}
        description="쓴 내용은 저장되지 않아요."
        cancelLabel="계속 쓰기"
        actions={[{ label: "그만두기", danger: true, onClick: onClose }]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={ask === "delete"}
        title="반복 할 일을 삭제할까요?"
        actions={[
          { label: "이 날만 삭제", soft: true, onClick: () => remove("this") },
          {
            label: "이후 전부 삭제",
            danger: true,
            onClick: () => remove("after"),
          },
        ]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={ask === "deleteOne"}
        title="할 일을 삭제할까요?"
        description={<b className="text-ink">{todo?.title}</b>}
        actions={[{ label: "삭제", danger: true, onClick: () => remove("all") }]}
        onClose={() => setAsk(null)}
      />
    </>
  );
}
