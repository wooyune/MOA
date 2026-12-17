"use client";

import { useState } from "react";
import ExistingWork from "@/components/records/ExistingWork";
import Badge from "@/components/common/Badge";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import Switch from "@/components/common/Switch";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import { createEvent, createEvents, deleteEvent, errorText, updateEvent, type EventDraft } from "@/lib/data";
import { playsFromEvent } from "@/lib/records/api";
import { resolveSource } from "@/lib/records/store";
import { useSession } from "@/lib/session";
import { isRepeating, ordered, type EventRow } from "@/lib/schedule";
import { dateLabel, rangeLabel, weekday, WEEKDAYS, type DateStr } from "@/lib/time";
import MiniCalendar from "./MiniCalendar";
import TimeRangePicker from "./TimeRangePicker";
import CategorySheet, { FlowerDot, useCategories, useDefaultCategoryName } from "./CategorySheet";

export type EditorTarget =
  | { mode: "new"; date: DateStr; start: number; end: number; scopeRoomId?: string; prefill?: { title?: string; categoryId?: string | null; memo?: string | null } }
  | { mode: "edit"; event: EventRow; occurrence: DateStr };

const QUICK = [
  { label: "30분", duration: 30 },
  { label: "1시간", duration: 60 },
  { label: "2시간", duration: 120 },
  { label: "3시간", duration: 180 },
  { label: "4시간", duration: 240 },
  { label: "하루 종일", start: 0, end: 1440 },
];

/**
 * H-02 일정 편집 시트. 홈과 모임방에서 같이 씁니다.
 * 반복 일정을 고치거나 지우면 "이 날만 / 이후 전부"를 고릅니다.
 */
export default function EventEditor({ target, onClose, onSaved }: { target: EditorTarget | null; onClose: () => void; onSaved: () => void }) {
  if (!target) return null;
  return <Editor key={target.mode === "edit" ? target.event.id + target.occurrence : `${target.date}-${target.start}`} target={target} onClose={onClose} onSaved={onSaved} />;
}

function Editor({ target, onClose, onSaved }: { target: EditorTarget; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const ev = target.mode === "edit" ? target.event : null;
  const scopeRoom = target.mode === "new" ? target.scopeRoomId : ev?.scope_room_id;
  const prefill = target.mode === "new" ? target.prefill : undefined; // 할 일 → 일정으로 만들기
  const [title, setTitle] = useState(ev?.title ?? prefill?.title?.slice(0, 30) ?? "");
  // 나의 기록 L-07: 비슷한 작품의 회차로 넣기로 고른 작품
  const [recordWork, setRecordWork] = useState<string | null>(null);
  const [memo, setMemo] = useState(ev?.memo ?? prefill?.memo ?? "");
  const [date, setDate] = useState<DateStr>(target.mode === "edit" ? target.occurrence : target.date);
  const [timed, setTimed] = useState(!ev?.all_day);
  const [blocksDay, setBlocksDay] = useState(!!ev?.blocks_day);
  const [start, setStart] = useState(ev?.all_day ? 19 * 60 : (ev?.start_min ?? (target.mode === "new" ? target.start : 0)));
  const [end, setEnd] = useState(ev?.all_day ? 20 * 60 : (ev?.end_min ?? (target.mode === "new" ? target.end : 30)));
  const [repeat, setRepeat] = useState<number[] | null>(ev?.repeat_days?.length ? ev.repeat_days : null);
  // 반복 "직접 설정": 달력에서 여러 날을 골라 날마다 한 번짜리 일정으로 저장 (새 일정만)
  const [picks, setPicks] = useState<DateStr[] | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(ev?.category_id ?? prefill?.categoryId ?? null);
  const [manage, setManage] = useState(false);
  const categories = useCategories();
  const defaultName = useDefaultCategoryName();
  const [until, setUntil] = useState<DateStr | null>(ev?.repeat_until ?? null);
  const [showDate, setShowDate] = useState(false);
  const [showUntil, setShowUntil] = useState(false);
  const [titleErr, setTitleErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<"save" | "delete" | "deleteOne" | "leave" | null>(null);
  const { settings } = useSession();
  const repeating = !!ev && isRepeating(ev);

  const draft = (): EventDraft => ({
    title: title.trim(),
    date,
    start_min: timed ? start : 0,
    end_min: timed ? end : 1440,
    all_day: !timed,
    blocks_day: !timed && blocksDay,
    repeat_days: repeat && repeat.length ? repeat : null,
    repeat_until: repeat && repeat.length ? until : null,
    scope_room_id: scopeRoom ?? null,
    category_id: categoryId,
    memo: memo.trim() || null,
    color: null, // 색은 카테고리를 따라감 (DB가 채움)
  });

  // 처음 값과 달라졌으면 바깥 누르기·Esc·닫기(✕)로 닫을 때 한 번 묻습니다
  const [initial] = useState(() => JSON.stringify(draft()));
  const dirty = JSON.stringify(draft()) !== initial || (!!picks && picks.join() !== date);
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

  const save = (scope: "all" | "this" | "after" = "all") =>
    run(async () => {
      if (target.mode === "new" && picks) await createEvents(draft(), picks, recordWork);
      else if (target.mode === "new") await createEvent(draft(), recordWork);
      else await updateEvent(target.event, target.occurrence, draft(), scope);
    }, picks && picks.length > 1 ? `일정 ${picks.length}개를 저장했어요` : "일정을 저장했어요");

  // 나의 기록을 켰으면: 지우는 일정에서 나온 기록이 있을 때 남길지·같이 지울지 먼저 물음
  const [recordAsk, setRecordAsk] = useState<{ scope: "all" | "this" | "after"; ids: string[] } | null>(null);
  const remove = async (scope: "all" | "this" | "after") => {
    if (target.mode !== "edit") return;
    if (settings?.records_enabled) {
      const ids = await playsFromEvent(target.event, target.occurrence, scope).catch(() => []);
      if (ids.length) {
        setAsk(null);
        setRecordAsk({ scope, ids });
        return;
      }
    }
    return removeWith(scope, null);
  };
  const removeWith = (scope: "all" | "this" | "after", records: { ids: string[]; keep: boolean } | null) =>
    run(async () => {
      if (target.mode !== "edit") return;
      if (records) await resolveSource(records.ids, records.keep);
      await deleteEvent(target.event, target.occurrence, scope);
    }, records?.keep ? "일정을 삭제하고 기록은 남겼어요" : "일정을 삭제했어요");

  const onSave = () => {
    if (!title.trim()) {
      setTitleErr(true);
      return;
    }
    if (repeating) setAsk("save");
    else save();
  };

  return (
    <>
      <Sheet
        open
        onClose={tryClose}
        title={target.mode === "new" ? "일정 추가" : "일정 수정"}
        aside={scopeRoom ? <Badge tone="todo">이 모임에만 적용</Badge> : repeating ? <Badge tone="talking">반복 일정</Badge> : undefined}
        footer={
          <div className="flex gap-2">
            {ev && (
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
            <Button block loading={busy} onClick={onSave} className={!title.trim() ? "opacity-60" : ""}>
              저장
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-5 pt-1">
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold">날짜</span>
            {picks ? (
              <div className="flex h-[52px] items-center rounded-lg bg-fill px-4 text-base text-sub">아래 반복 달력에서 고른 {picks.length}일</div>
            ) : (
              <button
                type="button"
                onClick={() => setShowDate((v) => !v)}
                aria-expanded={showDate}
                className="flex h-[52px] items-center justify-between rounded-lg bg-surface px-4 text-base shadow-[inset_0_0_0_1.5px_var(--color-border)]"
              >
                {dateLabel(date)}
                <Icon name="down" size={18} className="text-sub" />
              </button>
            )}
            {showDate && !picks && (
              <div className="rounded-xl bg-cream p-3">
                <MiniCalendar
                  value={date}
                  onChange={(d) => {
                    setDate(d);
                    if (until && until < d) setUntil(null);
                    setShowDate(false);
                  }}
                />
              </div>
            )}
          </div>

          <div>
            {target.mode==="new" && !scopeRoom && <ExistingWork title={title} category={categoryId} value={recordWork} onChange={setRecordWork}/>}
            <TextField
              label="제목"
              value={title}
              maxLength={30}
              showCount
              placeholder="예: 학원, 저녁 약속"
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleErr(false);
              }}
              error={titleErr ? "제목을 넣어 주세요" : undefined}
            />
            <p className="mt-1 text-caption font-normal text-sub">
              {scopeRoom ? "이 방에만 들어가고 내 캘린더와 다른 방에는 안 보여요" : !timed && !blocksDay ? "나에게만 보이고, 모임방에는 들어가지 않아요" : "나에게만 보이고, 모임방 멤버에게는 회색 '불가능'으로 보여요"}
            </p>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">
              메모 <span className="font-normal text-sub">(선택 · 나만 봐요)</span>
            </span>
            <textarea
              value={memo}
              maxLength={200}
              rows={2}
              placeholder="예: 준비물, 장소, 링크"
              onChange={(e) => setMemo(e.target.value)}
              className="min-h-[72px] resize-none rounded-lg bg-surface px-4 py-3 text-base leading-normal text-ink outline-none shadow-[inset_0_0_0_1.5px_var(--color-border)] placeholder:text-faint focus:shadow-[inset_0_0_0_2px_var(--color-navy)]"
            />
            {memo.length > 150 && <span className="self-end text-caption text-sub">{memo.length}/200</span>}
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">카테고리</span>
            <div role="radiogroup" aria-label="카테고리" className="flex flex-wrap gap-1.5">
              {[{ id: null as string | null, name: defaultName, color: null as string | null }, ...(categories ?? [])].map((c) => {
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
              <button type="button" onClick={() => setManage(true)} className="flex h-11 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-navy shadow-[inset_0_0_0_1.5px_var(--color-border)]">
                <Icon name="plus" size={16} /> 카테고리 관리
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Switch checked={timed} onChange={setTimed} label="시간 정하기" description={timed ? undefined : "시간 없이 날짜에만 둬요 (예: 생일, 시험 기간)"} />
            {timed ? (
              <TimeRangePicker
                start={start}
                end={end}
                quick={QUICK}
                onChange={(s, e) => {
                  setStart(s);
                  setEnd(e);
                }}
              />
            ) : (
              <div role="radiogroup" aria-label="모임방에서" className="flex flex-col gap-1.5">
                {[
                  { on: false, label: "모임방에 영향 없음", sub: "그날 다른 시간에는 모임을 잡을 수 있어요" },
                  { on: true, label: "하루 종일 안 돼요", sub: "모임방에서 이 날은 안 되는 날로 계산돼요" },
                ].map((o) => (
                  <button
                    key={o.label}
                    type="button"
                    role="radio"
                    aria-checked={blocksDay === o.on}
                    onClick={() => setBlocksDay(o.on)}
                    className={`flex flex-col items-start rounded-lg px-4 py-2.5 text-left ${blocksDay === o.on ? "bg-surface shadow-[inset_0_0_0_2px_var(--color-ink)]" : "bg-fill"}`}
                  >
                    <span className="text-sm font-bold">{o.label}</span>
                    <span className="text-caption font-normal text-sub">{o.sub}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold">반복</span>
            <div className="flex gap-1.5">
              {[
                { label: "안 함", on: !repeat && !picks, pick: () => (setRepeat(null), setPicks(null)) },
                { label: "요일마다", on: !!repeat, pick: () => (setRepeat(repeat ?? [weekday(date)]), setPicks(null)) },
                // 직접 설정은 새 일정만 (고른 날마다 일정이 하나씩 생김)
                ...(target.mode === "new"
                  ? [{ label: "직접 설정", on: !!picks, pick: () => (setRepeat(null), setShowDate(false), setPicks(picks ?? [date])) }]
                  : []),
              ].map((o) => (
                <button
                  key={o.label}
                  type="button"
                  aria-pressed={o.on}
                  onClick={o.pick}
                  className={`h-9 rounded-full px-3.5 text-[13px] font-semibold ${o.on ? "bg-navy text-white" : "bg-fill"}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {repeat && (
              <>
                <div className="flex justify-between gap-1">
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                    const on = repeat.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setRepeat(on ? repeat.filter((x) => x !== d) : ordered([...repeat, d]))}
                        className={`flex size-10 items-center justify-center rounded-full text-sm font-bold ${on ? "bg-navy text-white" : "bg-fill"}`}
                      >
                        {WEEKDAYS[d]}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setShowUntil((v) => !v)}
                  className="flex h-11 items-center justify-between rounded-lg bg-surface px-4 text-sm shadow-[inset_0_0_0_1.5px_var(--color-border)]"
                >
                  <span className="text-sub">종료일</span>
                  <span className="font-semibold">{until ? `${dateLabel(until)}까지` : "계속 반복"}</span>
                </button>
                {showUntil && (
                  <div className="rounded-xl bg-cream p-3">
                    <MiniCalendar
                      value={until}
                      min={date}
                      onChange={(d) => {
                        setUntil(d);
                        setShowUntil(false);
                      }}
                    />
                    {until && (
                      <button type="button" onClick={() => { setUntil(null); setShowUntil(false); }} className="mt-1 h-9 w-full text-[13px] font-semibold text-sub">
                        종료일 없이 계속 반복
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
            {picks && (
              <div className="flex flex-col gap-1.5">
                <div className="rounded-xl bg-cream p-3">
                  <MiniCalendar
                    values={picks}
                    initialMonth={date}
                    onToggle={(d) => {
                      const next = picks.includes(d) ? picks.filter((x) => x !== d) : [...picks, d].sort();
                      if (!next.length) return; // 하루는 남김
                      setPicks(next);
                      setDate(next[0]);
                    }}
                  />
                </div>
                <span className="text-caption text-sub">
                  {picks.length}일 골랐어요 · 고른 날을 다시 누르면 빠져요 · 달 이름을 누르면 휠로 달을 바꿔요
                </span>
              </div>
            )}
          </div>
        </div>
      </Sheet>

      {manage && <CategorySheet z="z-[60]" onClose={() => setManage(false)} />}
      <Modal
        open={ask === "leave"}
        title={target.mode === "new" ? "쓰던 일정을 그만둘까요?" : "고친 내용을 버릴까요?"}
        description="쓴 내용은 저장되지 않아요."
        cancelLabel="계속 쓰기"
        actions={[{ label: "그만두기", danger: true, onClick: onClose }]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={ask === "save"}
        title="반복 일정을 바꿀까요?"
        actions={[
          { label: "이 날만", onClick: () => save("this") },
          { label: "이후 전부", onClick: () => save("after") },
        ]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={ask === "delete"}
        title="반복 일정을 삭제할까요?"
        description="참여한 모임방에서도 빠져요."
        actions={[
          { label: "이 날만 삭제", soft: true, onClick: () => remove("this") },
          { label: "이후 전부 삭제", danger: true, onClick: () => remove("after") },
        ]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={ask === "deleteOne"}
        title="일정을 삭제할까요?"
        description={
          <>
            <b className="text-ink">{ev?.title}</b> · {timed ? rangeLabel(start, end) : "시간 없음"}
            <br />
            참여한 모임방에서도 빠져요.
          </>
        }
        actions={[{ label: "삭제", danger: true, onClick: () => remove("all") }]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={!!recordAsk}
        title="이 일정의 기록도 지울까요?"
        description={`나의 기록에 이 일정으로 남은 회차가 ${recordAsk?.ids.length ?? 0}개 있어요. 남기면 일정과 연결을 끊고 직접 넣은 기록으로 둬요.`}
        actions={[
          { label: "기록은 남기기", soft: true, onClick: () => recordAsk && removeWith(recordAsk.scope, { ids: recordAsk.ids, keep: true }) },
          { label: "기록도 지우기", danger: true, onClick: () => recordAsk && removeWith(recordAsk.scope, { ids: recordAsk.ids, keep: false }) },
        ]}
        onClose={() => setRecordAsk(null)}
      />
    </>
  );
}
