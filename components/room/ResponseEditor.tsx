"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { KindButton, MeetingMark } from "@/components/avail/AvailView";
import EventEditor, { type EditorTarget } from "@/components/calendar/EventEditor";
import OverlapAsk from "@/components/avail/OverlapAsk";
import { PickDaysButton, PickedMark } from "@/components/avail/PickDays";
import TimeSheet from "@/components/avail/TimeSheet";
import { StatusFlower } from "@/components/calendar/Flower";
import MonthCalendar from "@/components/calendar/MonthCalendar";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import { clock, STATUS_NAME, windowLabel, type DayStatus, type Keep } from "@/lib/avail";
import { isDateOnly } from "@/lib/room";
import { askHits, countDays, dayView, fitStarts, homeDiff, roomSpan, sourceText, trimDraft, type DayEdit, type DaysSource, type Draft, type EditKind, type Win } from "@/lib/roomDays";
import type { Occupied } from "@/lib/schedule";
import { DAY, dateLabel, durationLabel, monthStart, shortDate, today, weekday, WEEKDAYS, type DateStr } from "@/lib/time";
import HomeAsk from "./HomeAsk";
import { BottomBar, CARD, Line, Note, Tag, type TagTone } from "./RoomParts";

const TONE: Record<DayStatus, TagTone> = { ok: "lime", part: "sky", none: "gray", unset: "line" };
const plain = (d: DateStr) => dateLabel(d).replace(/ \(.\)$/, "");
const range = (wins: Win[]) => wins.map((w) => (w.start === 0 && w.end >= DAY ? "하루 종일" : windowLabel(w.start, w.end))).join(", ");

type Props = {
  src: DaysSource;
  linked: boolean;
  /** 처음 응답하는 중. direct = 불러올 홈 값이 없어 날을 골라야 함 */
  first: "home" | "direct" | null;
  day: DateStr | null;
  /** 다른 기기에서 먼저 바뀌었을 때 등 */
  notice?: ReactNode;
  pc: boolean;
  /** 끝나면 화면을 닫는 것은 부르는 쪽. home = 홈 모임 가능일에도 넣을 변경 */
  onSave: (draft: Draft, home: Draft) => Promise<void>;
  /** 여기서 내 일정을 추가한 뒤 */
  onEvent: () => void;
  onClose: () => void;
  setGuard: (fn: (() => boolean) | null) => void;
  /** 위쪽 바의 닫기 버튼이 부를 함수를 넘겨줌 */
  bindClose: (fn: () => void) => void;
};

/** 내 응답 수정: 달력에서 날을 누르고 가능 / 시간 지정 / 불가능. 방식(날짜만 / 시간까지)과 상관없이 같은 화면. [저장]을 눌러야 이 모임방에만 반영 */
export default function ResponseEditor({ src, linked, first, day, notice, pc, onSave, onEvent, onClose, setGuard, bindClose }: Props) {
  const toast = useToast();
  const { room, guest } = src;
  const span = useMemo(() => roomSpan(room), [room]);
  const dateOnly = isDateOnly(room);
  const [draft, setDraft] = useState<Draft>({});
  /** 되돌아갈 홈 값이 없음(게스트, 홈 가능일을 안 정한 회원) */
  const noHome = guest || first === "direct";
  const [sel, setSel] = useState<DateStr>(day && span.includes(day) ? day : (span[0] ?? room.range_start));
  const [month, setMonth] = useState(monthStart(sel));
  const [picks, setPicks] = useState<DateStr[] | null>(first === "direct" ? [] : null);
  const [stage, setStage] = useState<{ kind: EditKind; time: Win | null } | null>(null);
  const [all, setAll] = useState(false);
  const [timing, setTiming] = useState(false);
  const [ask, setAsk] = useState<{ kind: EditKind; time: Win | null; days: DateStr[]; list: Occupied[] } | null>(null);
  const [drop, setDrop] = useState(false);
  const [direct, setDirect] = useState(false);
  const [askBase, setAskBase] = useState(false);
  const [saving, setSaving] = useState(false);
  /** 홈에도 넣을지 묻는 중인 변경 */
  const [homeAsk, setHomeAsk] = useState<Draft | null>(null);
  const [event, setEvent] = useState<EditorTarget | null>(null);

  const view = (d: DateStr) => dayView(src, draft, d);
  const changes = trimDraft(src, linked, draft);
  const n = Object.keys(changes).length;
  const anyOpen = Object.values(changes).some((e) => e.kind === "all" || e.kind === "time");
  const canSave = first === "direct" ? anyOpen : first === "home" || n > 0;
  const dirty = n > 0 && !saving;

  const close = () => (dirty ? setDrop(true) : onClose());
  useEffect(() => {
    setGuard(() => {
      if (!dirty) return false;
      setDrop(true);
      return true;
    });
    bindClose(close);
    return () => setGuard(null);
  });
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const put = (kind: EditKind, days: DateStr[], time: Win | null = null, keep: Keep[] = []) => {
    const prev = draft;
    const edit: DayEdit = { kind, time, keep };
    setDraft({ ...draft, ...Object.fromEntries(days.map((d) => [d, edit])) });
    setPicks(null);
    setStage(null);
    setAsk(null);
    const what = kind === "all" ? "가능으로 바꿨어요" : kind === "off" ? "불가능으로 바꿨어요" : kind === "base" ? (noHome ? "비웠어요" : "홈 기준으로 되돌렸어요") : `${windowLabel(time!.start, time!.end)}로 바꿨어요`;
    toast(`${days.length > 1 ? `${days.length}일을` : `${plain(days[0])}을`} ${what}. 아직 저장 전이에요`, { label: "되돌리기", onClick: () => setDraft(prev) });
  };
  const request = (kind: EditKind, days: DateStr[], time: Win | null = null) => {
    if (kind === "off" || kind === "base") return put(kind, days);
    const open = days.filter((d) => !dayView(src, {}, d).lock);
    if (!open.length) return toast("시간 미정인 확정 모임이 있는 날이라 바꿀 수 없어요");
    const list = askHits(src, open, time);
    if (list.length) return setAsk({ kind, time, days: open, list });
    put(kind, open, time);
  };
  const save = async (home: Draft | null = null) => {
    const diff = homeDiff(src, changes);
    if (!home && Object.keys(diff).length) return setHomeAsk(diff);
    setHomeAsk(null);
    setSaving(true);
    try {
      await onSave(changes, home ?? {});
    } finally {
      setSaving(false);
    }
  };

  const e = view(sel);
  const edit = draft[sel];
  const kindOf = edit ? edit.kind : e.set;
  const own = span.filter((d) => view(d).own);
  const source = sourceText(src, linked, draft, sel);
  const play = durationLabel(room.playtime_min);
  const fits = fitStarts(e.free, room.playtime_min);
  const fit =
    dateOnly || !e.free.length
      ? ""
      : fits.length
        ? `${fits.map((w) => (w.from === w.to ? `${clock(w.from)}에만` : `${clock(w.from)}~${clock(w.to)} 사이에`)).join(", ")} 시작할 수 있어요`
        : `플레이타임 ${play}보다 짧아서 추천에는 들어가지 않아요`;

  const kinds = (on: EditKind | null, go: (k: EditKind) => void, time: Win | null) => (
    <div role="group" aria-label="바꾸기" className="flex gap-1.5">
      <KindButton label="가능" sub="하루 종일" on={on === "all"} disabled={saving} onClick={() => go("all")} />
      <KindButton label="시간 지정" sub={on === "time" && time ? windowLabel(time.start, time.end).replace("다음 날 ", "+") : "시작~종료"} on={on === "time"} disabled={saving} onClick={() => setTiming(true)} />
      <KindButton label="불가능" sub="하루 전체" on={on === "off"} disabled={saving} onClick={() => go("off")} />
    </div>
  );
  /** 되돌리기는 매번 쓰는 버튼이 아니라 글자 버튼으로 */
  const back = (on: boolean, go: () => void) => (
    <button type="button" aria-pressed={picks ? on : undefined} disabled={saving || (!guest && !src.home)} onClick={go} className={`h-11 rounded-lg px-2 text-[13px] font-bold disabled:text-faint ${on ? "bg-sky-light" : "text-navy"}`}>
      {noHome ? "비우기" : "홈 기준으로 되돌리기"}
    </button>
  );
  const canBack = edit ? edit.kind !== "base" : e.own || (src.submitted && !linked && !noHome);

  const calendar = (
    <div>
      <MonthCalendar
        month={month}
        onMonthChange={setMonth}
        minMonth={monthStart(span[0] ?? room.range_start)}
        maxMonth={monthStart(room.range_end)}
        showToday={false}
        controls={picks ? undefined : <PickDaysButton onClick={() => { setPicks([]); setStage(null); }} className="flex" />}
        selected={picks ? null : sel}
        onSelect={(d) => {
          if (!span.includes(d)) return;
          if (picks) setPicks(picks.includes(d) ? picks.filter((x) => x !== d) : [...picks, d].sort());
          else setSel(d);
        }}
        look={(d) => {
          if (!span.includes(d)) return { flower: { colors: [] }, disabled: true, label: d < today() ? "지난 날" : "조율 기간이 아니에요" };
          const v = view(d);
          const meet = !!v.lock || v.cut.some((o) => o.event.kind === "meeting");
          return {
            flower: { colors: [], status: v.status },
            label: [STATUS_NAME[v.status], meet ? "확정 모임 있음" : "", v.own && !guest ? "직접 고친 날" : ""].filter(Boolean).join(", "),
            marks: meet ? <MeetingMark /> : undefined,
            corner: picks?.includes(d) ? <PickedMark /> : v.own && !guest ? <span className="block size-[9px] rounded-full bg-navy shadow-[0_0_0_2px_var(--color-cream)]" /> : undefined,
            picked: picks ? picks.includes(d) : undefined,
          };
        }}
      />
      <ul aria-label="달력 표시" className="flex flex-wrap justify-center gap-x-3 gap-y-1 pt-1 text-caption font-normal text-sub">
        {(["ok", "part", "none", "unset"] as const).map((s) => (
          <li key={s} className="flex items-center gap-1">
            <span className="relative size-4">
              <StatusFlower status={s} size={18} />
            </span>
            {STATUS_NAME[s]}
          </li>
        ))}
        {!guest && (
          <>
            <li className="flex items-center gap-1">
              <MeetingMark inline />
              확정 모임
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-[9px] rounded-full bg-navy" />
              직접 고친 날
            </li>
          </>
        )}
      </ul>
    </div>
  );

  const single = (
    <div className="flex flex-col gap-2.5">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-subtitle font-bold">{dateLabel(sel)}</h2>
          <Tag tone={TONE[e.status]}>{STATUS_NAME[e.status]}</Tag>
        </div>
        <p className="mt-1 text-body font-semibold">
          {e.lock ? "다른 확정 모임이 있어요" : e.status === "none" ? (e.cut.length ? "일정이 있어서 비는 시간이 없어요" : "이 모임에 참여하지 않는 날이에요") : e.status === "unset" ? "되는지 골라 주세요" : range(e.free)}
        </p>
        {source && <p className="mt-0.5 text-[13px] leading-normal text-sub">{source}</p>}
        {fit && !e.lock && <p className="text-[13px] leading-normal text-sub">{fit}</p>}
      </div>
      {e.lock ? (
        <div className="flex gap-2.5 rounded-lg bg-routine px-3.5 py-3">
          <span aria-hidden className="w-1 shrink-0 rounded-full bg-navy" />
          <p className="min-w-0 flex-1 text-[13px] leading-normal text-sub">
            <b className="block text-sm text-ink">{e.lock.title}</b>
            시간을 아직 정하지 않은 확정 모임이라 하루 전체를 비워 뒀어요. 그 모임방에서 시간을 정하면 나머지 시간을 쓸 수 있어요.
          </p>
        </div>
      ) : (
        kinds(kindOf, (k) => request(k, [sel]), edit?.time ?? e.win)
      )}
      {!e.lock && e.cut.length > 0 && (
        <p className="text-[13px] leading-normal text-sub">
          내 일정 때문에 빠진 시간: {e.cut.map((o) => `${o.event.title || "일정"} ${windowLabel(o.from, o.to)}`).join(", ")}
          <br />
          나에게만 보여요.
        </p>
      )}
      {(canBack || !guest) && (
        <div className="-mx-2 -mb-2 flex flex-wrap items-center">
          {!guest && (
            <button type="button" disabled={saving} onClick={() => setEvent({ mode: "new", date: sel, start: 19 * 60, end: 22 * 60 })} className="flex h-11 items-center gap-1 rounded-lg px-2 text-[13px] font-bold text-navy disabled:text-faint">
              <Icon name="plus" size={16} />
              이날 내 일정 추가
            </button>
          )}
          {canBack && !e.lock && back(false, () => request("base", [sel]))}
        </div>
      )}
    </div>
  );

  const now = picks?.length ? countDays(view, picks) : null;
  const multi = picks && (
    <div className="flex flex-col gap-2.5">
      <div className="flex min-h-11 items-center gap-2">
        <p aria-live="polite" className="flex-1 text-body font-bold">
          {picks.length ? `${picks.length}일 선택됨` : first === "direct" ? "되는 날을 달력에서 골라 주세요" : "바꿀 날짜를 눌러 골라 주세요"}
        </p>
        {picks.length > 0 && (
          <button type="button" onClick={() => setPicks([])} className="h-11 px-1 text-[13px] font-semibold text-sub">
            선택 해제
          </button>
        )}
      </div>
      <div role="group" aria-label="요일로 고르기" className="-mt-1 flex gap-1">
        {WEEKDAYS.map((w, i) => {
          const days = span.filter((d) => weekday(d) === i);
          const on = days.length > 0 && days.every((d) => picks.includes(d));
          return (
            <button key={w} type="button" aria-pressed={on} aria-label={`${w}요일 모두`} disabled={!days.length} onClick={() => setPicks(on ? picks.filter((d) => !days.includes(d)) : [...new Set([...picks, ...days])].sort())} className={`h-11 min-w-0 flex-1 rounded-lg text-sm font-bold disabled:text-faint ${on ? "bg-navy text-white" : "bg-sky-light"}`}>
              {w}
            </button>
          );
        })}
      </div>
      {now && (
        <div>
          <div className="flex items-center gap-2 text-[13px] text-sub">
            <span className="min-w-0 flex-1">지금 {(["ok", "part", "none", "unset"] as const).filter((k) => now[k]).map((k) => `${STATUS_NAME[k]} ${now[k]}일`).join(", ")}</span>
            <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="flex h-11 min-w-[60px] shrink-0 items-center justify-end font-semibold text-ink">
              {all ? "접기" : "모두 보기"}
            </button>
          </div>
          {all && (
            <ul className="max-h-[200px] overflow-y-auto border-y border-line">
              {picks.map((d) => (
                <li key={d} className="flex min-h-11 items-center gap-2 border-b border-line text-[13px] last:border-0">
                  <b>{dateLabel(d)}</b>
                  <span className="flex-1 text-sub">{STATUS_NAME[view(d).status]}</span>
                  <button type="button" aria-label={`${plain(d)} 빼기`} onClick={() => setPicks(picks.filter((x) => x !== d))} className="flex size-11 items-center justify-center text-sub">
                    <Icon name="close" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <span className="text-[13px] font-semibold">어떻게 바꿀까요?</span>
      {kinds(stage?.kind ?? null, (kind) => setStage({ kind, time: null }), stage?.time ?? null)}
      <div className="-mx-2 -my-1.5">{back(stage?.kind === "base", () => setStage({ kind: "base", time: null }))}</div>
      <p aria-live="polite" className="text-[13px] leading-normal text-sub">
        {!picks.length
          ? "달을 넘겨도 고른 날은 그대로 있어요."
          : !stage
            ? "아직 바뀐 것은 없어요."
            : `${picks.length}일이 ${stage.kind === "all" ? "가능으로" : stage.kind === "time" ? `${windowLabel(stage.time!.start, stage.time!.end)} 가능으로` : stage.kind === "off" ? "불가능으로" : noHome ? "비워진 상태로" : "홈 기준으로"} 바뀌어요. 저장하기 전까지는 내 화면에만 보여요.`}
      </p>
      <div className="flex gap-2">
        <Button variant="ghost" className="shrink-0" onClick={() => { setPicks(null); setStage(null); }}>
          {first === "direct" ? "하루씩 고르기" : "취소"}
        </Button>
        <Button block className="!px-2" disabled={!picks.length || !stage} onClick={() => stage && request(stage.kind, picks, stage.time)}>
          {picks.length ? `선택한 ${picks.length}일에 적용` : "적용"}
        </Button>
      </div>
    </div>
  );

  const bar = (
    <div className="flex gap-2">
      <Button size="lg" variant="ghost" className="flex-1" disabled={saving} onClick={close}>
        취소
      </Button>
      <Button size="lg" className="flex-[2] !px-2" disabled={!canSave} loading={saving} onClick={() => void save()}>
        {first ? "이대로 제출하기" : n ? `${n}일 저장` : "저장"}
      </Button>
    </div>
  );

  return (
    <div className="flex flex-1 flex-col gap-3 pb-4 pt-1">
      {notice}
      <Note>{guest ? "이 모임에만 쓰이는 응답이에요. 고르지 않은 날은 안 되는 날로 계산해요." : first === "direct" ? "이 모임방에만 적용돼요. 고르지 않은 날은 아직 안 정함으로 보여요." : "이 모임방에만 적용돼요. 홈 가능일에도 반영할지는 저장할 때 물어봐요."}</Note>
      <div className="flex flex-col gap-3 md:grid md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:items-start md:gap-5">
        <div className="min-w-0 md:rounded-card md:bg-surface md:p-5 md:shadow-[0_0_0_1px_var(--color-line)]">{calendar}</div>
        <div className="flex min-w-0 flex-col gap-3">
          <section aria-label={picks ? "여러 날 한 번에 바꾸기" : "그날 바꾸기"} className={`${CARD} p-3.5 md:p-[18px]`}>
            {multi ?? single}
          </section>
          {own.length > 0 && !guest && !picks && (
            <section className={`${CARD} px-3.5`}>
              <Line title={`이 모임에서 직접 고친 날 ${own.length}일`} sub="날짜별로 홈 기준으로 되돌릴 수 있어요" onClick={() => setDirect(true)} />
            </section>
          )}
          {pc && !picks && bar}
        </div>
      </div>
      {!pc && !picks && <BottomBar>{bar}</BottomBar>}

      {timing && (
        <TimeSheet
          who={picks ? `고른 ${picks.length}일` : dateLabel(sel)}
          initial={(picks ? stage?.time : (edit?.time ?? (e.set === "time" ? e.win : null))) ?? { start: 19 * 60, end: 23 * 60 }}
          saveLabel="이 시간으로 정하기"
          onClose={() => setTiming(false)}
          onSave={(time) => {
            setTiming(false);
            if (picks) setStage({ kind: "time", time });
            else request("time", [sel], time);
          }}
        />
      )}
      {homeAsk && <HomeAsk room={room} me={src.me} draft={homeAsk} onPick={(yes) => void save(yes ? homeAsk : {})} onClose={() => setHomeAsk(null)} />}
      <EventEditor target={event} onClose={() => setEvent(null)} onSaved={onEvent} />
      {ask && (
        <OverlapAsk
          scope="room"
          who={`${ask.days.length > 1 ? `${ask.days.length}일` : plain(ask.days[0])} · ${ask.time ? windowLabel(ask.time.start, ask.time.end) : "하루 종일"}`}
          list={ask.list}
          onSave={(keep) => put(ask.kind, ask.days, ask.time, keep)}
          onClose={() => setAsk(null)}
        />
      )}
      <Sheet
        open={direct}
        onClose={() => setDirect(false)}
        title="직접 고친 날"
        footer={
          own.length > 1 ? (
            <Button size="lg" block variant="soft" onClick={() => setAskBase(true)}>
              모두 홈 기준으로 되돌리기
            </Button>
          ) : undefined
        }
      >
        <p className="pb-2 text-[13px] leading-normal text-sub">홈에서 가능일을 바꿔도 이 날들은 그대로예요.</p>
        {own.map((d) => (
          <Line
            key={d}
            title={dateLabel(d)}
            sub={view(d).free.length ? range(view(d).free) : STATUS_NAME[view(d).status]}
            aside={
              <button type="button" onClick={() => put("base", [d])} className="h-11 shrink-0 px-2 text-sm font-bold text-navy">
                홈 기준으로
              </button>
            }
          />
        ))}
        {!own.length && <Note>모두 홈의 가능일을 따르고 있어요.</Note>}
      </Sheet>
      <Modal
        open={askBase}
        title="모두 홈 기준으로 되돌릴까요?"
        description={`직접 고친 ${own.length}일(${own.slice(0, 3).map(shortDate).join(", ")}${own.length > 3 ? " 외" : ""})이 지금 홈의 가능일로 바뀌어요. 저장해야 반영되고, 다른 모임방은 그대로예요.`}
        actions={[
          {
            label: "모두 되돌리기",
            onClick: () => {
              setAskBase(false);
              setDirect(false);
              put("base", own);
            },
          },
        ]}
        onClose={() => setAskBase(false)}
      />
      <Modal
        open={drop}
        title="바꾼 내용을 버릴까요?"
        description={first ? "저장하지 않은 변경이 사라져요." : "저장하지 않은 변경이 사라져요. 전에 낸 응답은 그대로예요."}
        cancelLabel="계속 수정하기"
        actions={[{ label: "버리기", danger: true, onClick: onClose }]}
        onClose={() => setDrop(false)}
      />
    </div>
  );
}
