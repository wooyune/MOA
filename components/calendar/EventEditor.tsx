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
import { reportFail } from "@/lib/report";
import { isRepeating, ordered, periodDraft, type EventRow } from "@/lib/schedule";
import { addDays, dateLabel, DAY, diffDays, rangeLabel, weekday, WEEKDAYS, type DateStr } from "@/lib/time";
import DateField, { dayName, type Period } from "./DateField";
import MiniCalendar from "./MiniCalendar";
import PeriodTime from "./PeriodTime";
import TimeRangePicker from "./TimeRangePicker";
import ExportSheet from "./ExportSheet";
import { fromEvent } from "@/lib/calendar";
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

/** 저장된 기간 일정 → 입력 칸 값. 종료 시각은 종료일 0시부터의 분(0이면 그날 0시에 끝남) */
function periodOf(ev: EventRow | null): (Period & { end: number }) | null {
  if (!ev?.period_end_min) return null;
  const end = ev.period_end_min;
  return ev.all_day ? { from: ev.date, to: addDays(ev.date, end / DAY - 1), end: 20 * 60 } : { from: ev.date, to: addDays(ev.date, Math.floor(end / DAY)), end: end % DAY };
}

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
  // 기간 일정: 원본 한 줄. 있으면 date 대신 이 시작일·종료일을 씀
  const [saved] = useState(() => periodOf(ev));
  const [period, setPeriod] = useState<Period | null>(saved && { from: saved.from, to: saved.to });
  const [timed, setTimed] = useState(!ev?.all_day);
  const [blocksDay, setBlocksDay] = useState(!!ev?.blocks_day);
  const [start, setStart] = useState(ev?.all_day ? 19 * 60 : (ev?.start_min ?? (target.mode === "new" ? target.start : 0)));
  const [end, setEnd] = useState(saved ? saved.end : ev?.all_day ? 20 * 60 : (ev?.end_min ?? (target.mode === "new" ? target.end : 30)));
  const [repeat, setRepeat] = useState<number[] | null>(ev?.repeat_days?.length ? ev.repeat_days : null);
  // 반복 "직접 설정": 달력에서 여러 날을 골라 날마다 한 번짜리 일정으로 저장 (새 일정만)
  const [picks, setPicks] = useState<DateStr[] | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(ev?.category_id ?? prefill?.categoryId ?? null);
  const [manage, setManage] = useState(false);
  const categories = useCategories();
  const defaultName = useDefaultCategoryName();
  const [until, setUntil] = useState<DateStr | null>(ev?.repeat_until ?? null);
  const [showDate, setShowDate] = useState(false);
  const [side, setSide] = useState<"start" | "end" | null>(null);
  const [showUntil, setShowUntil] = useState(false);
  const [titleErr, setTitleErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<"save" | "delete" | "deleteOne" | "leave" | null>(null);
  const [exporting, setExporting] = useState(false);
  const repeating = !!ev && isRepeating(ev);

  const span = period && periodDraft(period.from, period.to, timed ? { start, end } : null);
  const draft = (): EventDraft => ({
    title: title.trim(),
    // 24시간 안에 끝나면 지금까지와 같은 하루 일정으로 저장됨
    ...(span ?? { date, start_min: timed ? start : 0, end_min: timed ? end : 1440, period_end_min: null }),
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

  const pickDay = (d: DateStr) => {
    setDate(d);
    if (period) {
      setPeriod(null);
      setEnd(end <= start ? end + DAY : end); // 이른 시각에 끝나면 다음 날까지
    }
    if (until && until < d) setUntil(null);
    setShowDate(false);
  };
  const pickPeriod = (p: Period) => {
    setPeriod(p);
    if (!period && end > DAY) setEnd(end - DAY);
    setDate(p.from);
    setShowDate(false);
  };

  const run = async (fn: () => Promise<void>, msg: string, work: "save" | "delete" = "save") => {
    setBusy(true);
    try {
      await fn();
      toast(msg);
      onSaved();
      onClose();
    } catch (e) {
      reportFail("event", work, e);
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

  // 지우는 일정에서 나온 기록이 있을 때 남길지·같이 지울지 먼저 물음
  const [recordAsk, setRecordAsk] = useState<{ scope: "all" | "this" | "after"; ids: string[] } | null>(null);
  const remove = async (scope: "all" | "this" | "after") => {
    if (target.mode !== "edit") return;
    let ids: string[];
    try {
      ids = await playsFromEvent(target.event, target.occurrence, scope);
    } catch (e) {
      // 기록이 있는지 모른 채 지우지 않음
      reportFail("event", "delete", e);
      return toast(errorText(e, "연결된 기록을 확인하지 못해 지우지 않았어요. 다시 시도해주세요."));
    }
    if (ids.length) {
      setAsk(null);
      setRecordAsk({ scope, ids });
      return;
    }
    return removeWith(scope, null);
  };
  const removeWith = (scope: "all" | "this" | "after", records: { ids: string[]; keep: boolean } | null) =>
    run(async () => {
      if (target.mode !== "edit") return;
      if (records) await resolveSource(records.ids, records.keep);
      await deleteEvent(target.event, target.occurrence, scope);
    }, records?.keep ? "일정을 삭제하고 기록은 남겼어요" : "일정을 삭제했어요", "delete");

  const onSave = () => {
    if (!title.trim()) {
      setTitleErr(true);
      return;
    }
    if (period && !span) return; // 종료가 시작보다 이름: 시간 칸 아래에 안내가 보임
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
            <Button block loading={busy} onClick={onSave} disabled={!!period && !span} className={!title.trim() ? "opacity-60" : ""}>
              저장
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-5 pt-1">
          {picks ? (
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold">날짜</span>
              <div className="flex h-[52px] items-center rounded-lg bg-fill px-4 text-base text-sub">아래 반복 달력에서 고른 {picks.length}일</div>
            </div>
          ) : (
            <DateField
              date={date}
              period={period}
              open={showDate}
              side={side}
              // 시간이 있으면 며칠인지보다 걸리는 시간("총 6시간")이 맞아서 아래 시간 칸에서만 보여줌
              badge={period && !timed ? `${diffDays(period.from, period.to) + 1}일` : undefined}
              blocked={!!repeat}
              onOpen={(o) => {
                setSide(null);
                setShowDate(o);
              }}
              onDay={pickDay}
              onPeriod={pickPeriod}
            />
          )}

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
            {timed && period ? (
              <PeriodTime
                period={period}
                start={start}
                end={end}
                onChange={(s, e) => {
                  setStart(s);
                  setEnd(e);
                }}
                onDate={(k) => {
                  setSide(k);
                  setShowDate(true);
                }}
              />
            ) : timed ? (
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
              <div role="radiogroup" aria-label="모임 가능일에 반영" className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold">모임 가능일에 반영</span>
                {[
                  { on: false, label: "모임방에 영향 없음", sub: period ? "이 기간에도 모임을 잡을 수 있어요" : "그날 다른 시간에는 모임을 잡을 수 있어요" },
                  {
                    on: true,
                    label: period ? "기간 내내 불가능" : "하루 종일 불가능",
                    sub: period ? `온라인과 오프라인 모두 ${diffDays(period.from, period.to) + 1}일 동안 빠져요` : "온라인과 오프라인 모두 이날은 빠져요",
                  },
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
            {period ? (
              <p className="rounded-lg bg-fill px-4 py-3 text-[13px] leading-normal text-sub">기간 일정은 반복할 수 없어요. 반복하려면 날짜를 [하루]로 변경해 주세요.</p>
            ) : (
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
            )}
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
          {ev && !scopeRoom && (
            <button type="button" onClick={() => (dirty ? toast("먼저 저장한 뒤에 추가해 주세요") : setExporting(true))} className="flex h-11 items-center gap-1 self-start text-sm font-bold text-navy">
              <Icon name="share" size={18} /> 다른 캘린더에도 추가
            </button>
          )}
        </div>
      </Sheet>
      {exporting && ev && <ExportSheet z="z-[60]" event={fromEvent(ev)} detail={ev.memo ? { label: "메모도 넣기", note: "공유하는 캘린더라면 다른 사람에게 보일 수 있어요", fields: { note: ev.memo } } : undefined} onClose={() => setExporting(false)} />}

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
            <b className="text-ink">{ev?.title}</b>
            {saved ? null : ` · ${ev?.all_day ? "시간 없음" : rangeLabel(ev?.start_min ?? 0, ev?.end_min ?? 0)}`}
            <br />
            {saved && ev ? `${dayName(ev.date)} ~ ${dayName(addDays(ev.date, Math.ceil(ev.period_end_min! / DAY) - 1))} 전체가 지워져요. ` : ""}이 일정 때문에 빠졌던 시간만 다시 계산되고, 직접 정한 날은 그대로예요.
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
