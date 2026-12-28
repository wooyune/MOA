"use client";

import { useState, type ReactNode } from "react";
import type { RoomTone } from "@/components/calendar/Flower";
import MonthCalendar from "@/components/calendar/MonthCalendar";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import { STATUS_NAME, windowLabel } from "@/lib/avail";
import { waitingOf } from "@/lib/room";
import { dayView, mostOverlap, roomSpan, startText, type DaysSource, type Overlap } from "@/lib/roomDays";
import { dateLabel, durationLabel, endLabel, hhmm, monthStart, nowMin, TIMES, today, type DateStr } from "@/lib/time";
import { CARD, Line, names, Note, Tag, type TagTone } from "./RoomParts";
import { RecheckAsk } from "./Recheck";
import { barsOf, dayFacts, type Board, type View } from "./useBoard";

/** [날짜별 | 시간별]: 내가 보는 방식만 바꿈 */
export function ViewPill({ view, onView }: { view: View; onView: (v: View) => void }) {
  return (
    <div role="radiogroup" aria-label="나만 보는 방식" className="flex h-11 shrink-0 items-center rounded-full bg-fill px-[3px]">
      {(["date", "time"] as const).map((v) => (
        <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => onView(v)} className="flex h-11 items-center">
          <span className={`flex h-9 items-center whitespace-nowrap rounded-full px-3 text-[13px] font-bold ${view === v ? "bg-surface text-ink shadow-[0_1px_2px_rgba(31,42,68,0.15)]" : "text-sub"}`}>{v === "date" ? "날짜별" : "시간별"}</span>
        </button>
      ))}
    </div>
  );
}

export function ViewNote({ b }: { b: Board }) {
  if (b.view === b.own) return null;
  return (
    <Note>
      {b.view === "date" ? (
        <>
          나에게만 날짜별로 보여요. 이 모임은 <b>날짜와 시간</b>을 맞추고 있어서, 확정할 때는 시간까지 확인해요.
        </>
      ) : (
        <>
          나에게만 시간별로 보여요. 이 모임은 <b>날짜만</b> 맞추고 있어요.
        </>
      )}
    </Note>
  );
}

export const baseText = (b: Board) => (b.day.complete ? `${b.day.n}명 모두 응답했어요` : b.day.ready ? `현재 참여한 ${b.day.n}명 기준이에요` : b.day.n ? `지금 응답한 ${b.day.n}명 기준이에요` : "아직 응답한 사람이 없어요");
/** 응답한 사람이 최소 인원보다 적으면 아직 색으로 나누지 않음 */
export const isFew = (b: Board) => b.day.n < (b.room.min_members ?? 2);

function badgeOf(b: Board, count: number): { tone: TagTone; text: string } {
  const n = b.day.n;
  const all = count > 0 && count === n;
  return { tone: all ? "navy" : count > 0 && count === n - 1 ? "mid" : count >= b.day.need && count > 0 ? "sky" : "gray", text: all && b.day.complete ? "전원 가능" : `${count}명 가능` };
}

/** 추천 일정: 모두 되는 날 3개 + 1명 어려운 날 2개. 누르면 그날 자세히 */
export function Recs({ b, isHost, selected, onView, onDay, onAlts, onDirect }: { b: Board; isHost: boolean; selected: DateStr | null; onView: (v: View) => void; onDay: (d: DateStr) => void; onAlts: () => void; /** 방장: 추천에 없는 날로 직접 확정 */ onDirect?: () => void }) {
  const [more, setMore] = useState(false);
  const list = b.calc.candidates;
  const best = [...b.calc.stats.values()].filter((s) => s.date >= today()).reduce<{ date: DateStr; best: number } | null>((a, s) => (s.best > (a?.best ?? 0) ? s : a), null);
  const noFull = b.day.n > 0 && !list.some((c) => c.status === "all");
  return (
    <section data-guide="recs" aria-label="추천 일정" className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-subtitle font-bold">추천 일정</h2>
          <p className="text-caption font-normal text-sub">{baseText(b)}</p>
          {isHost && b.day.ready && !b.day.complete && list.length > 0 && <p className="text-caption font-normal text-sub">날짜를 눌러 지금 인원으로 확정할 수 있어요</p>}
        </div>
        <ViewPill view={b.view} onView={onView} />
      </div>
      <ViewNote b={b} />
      {b.day.n === 0 && (
        <p className={`${CARD} px-4 py-3.5 text-[13px] text-sub`}>한 명이라도 응답하면 여기에 되는 날이 나와요.</p>
      )}
      {noFull && (
        <div className={`${CARD} px-4 py-3.5`}>
          <p className="text-body font-bold">{b.day.complete ? "모두" : `응답한 ${b.day.n}명이 모두`} 되는 {b.view === "date" ? "날짜가" : "시간이"} 아직 없어요</p>
          <p className="mt-0.5 text-[13px] text-sub">{best ? `가장 많이 되는 날은 ${dateLabel(best.date)}이고 ${best.best}명이 가능해요.` : "내 응답에서 되는 날을 더 넣어 보세요."}</p>
          {isHost && b.day.ready && (
            <button type="button" onClick={onAlts} className="h-11 text-sm font-bold text-navy">
              조건을 바꾸면 되는지 보기
            </button>
          )}
        </div>
      )}
      {list.length > 0 && (
        <div className={`${CARD} overflow-hidden`}>
          <ul>
            {(more ? list : list.slice(0, 3)).map((c) => {
              const f = dayFacts(b, c.date);
              const who = [f.no.length ? `어려운 멤버: ${names(b.day, f.no)}` : "", f.unset.length ? `아직 안 정함: ${names(b.day, f.unset)}` : ""].filter(Boolean).join(" · ");
              const badge = badgeOf(b, c.ok.length);
              const overlap = f.best.length === c.ok.length ? "시간까지 맞아요" : f.best.length < 2 ? "겹치는 시간은 없어요" : `시간까지 맞는 사람은 ${f.best.length}명이에요`;
              return (
                <li key={c.date} className="border-b border-line last:border-0">
                  <button type="button" aria-current={selected === c.date || undefined} onClick={() => onDay(c.date)} className={`flex min-h-16 w-full items-center gap-2 py-2.5 pl-3.5 pr-3 text-left ${selected === c.date ? "md:bg-routine" : ""}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-bold">{dateLabel(c.date)}</span>
                      <span className="block text-[13px] font-normal">{b.view === "time" ? startText(f.starts) : b.own === "time" ? overlap : "날짜 기준이에요"}</span>
                      {who && <span className="block break-words text-[13px] font-normal text-sub">{who}</span>}
                    </span>
                    <Tag tone={badge.tone}>{badge.text}</Tag>
                    <Icon name="forward" size={18} className="shrink-0 text-sub" />
                  </button>
                </li>
              );
            })}
          </ul>
          {list.length > 3 && !more && (
            <button type="button" onClick={() => setMore(true)} className="h-11 w-full border-t border-line text-sm font-bold text-navy">
              {list.length - 3}개 더 보기
            </button>
          )}
        </div>
      )}
      {onDirect && (
        <section aria-label="직접 정하기" className={`${CARD} px-3.5`}>
          <Line title="날짜를 직접 정해서 확정하기" sub="이미 정한 날이 있거나 추천에 없을 때" onClick={onDirect} />
        </section>
      )}
    </section>
  );
}

/** 모임 달력: 날짜마다 되는 인원 */
export function RoomCalendar({ b, selected, onSelect }: { b: Board; selected: DateStr | null; onSelect: (d: DateStr) => void }) {
  const { room } = b;
  const span = roomSpan(room);
  const first = span[0] ?? room.range_start;
  const [month, setMonth] = useState(monthStart(selected ?? first));
  const [seen, setSeen] = useState(selected);
  // 추천에서 다른 달의 날을 누르면 달력도 그 달로
  if (selected !== seen) {
    setSeen(selected);
    if (selected) setMonth(monthStart(selected));
  }
  const few = isFew(b);
  return (
    <div>
      <MonthCalendar
        month={month}
        onMonthChange={setMonth}
        minMonth={monthStart(first)}
        maxMonth={monthStart(room.range_end)}
        showToday={false}
        selected={selected}
        onSelect={(d) => span.includes(d) && onSelect(d)}
        look={(d) => {
          const s = b.calc.stats.get(d);
          if (!s || d < first) return { room: { tone: "none" }, disabled: true, label: d < today() ? "지난 날" : "조율 기간이 아니에요" };
          const tone: RoomTone = few ? "few" : s.status === "all" ? "all" : s.status === "minus1" ? "one" : s.status === "enough" ? "min" : "low";
          const all = tone === "all" && b.day.complete;
          return { room: { tone, sub: all ? "전원" : `${s.best}명` }, label: all ? "전원 가능" : `${s.best}명 가능${tone === "one" ? ", 1명 어려움" : tone === "low" ? (room.min_members ? ", 최소 인원보다 적음" : ", 2명 이상 어려움") : ""}` };
        }}
      />
      {few ? (
        <p className="pt-1.5 text-caption font-normal text-sub">응답한 사람이 {b.room.min_members ?? 2}명보다 적어서 아직 색을 칠하지 않았어요. 숫자는 지금 되는 사람 수예요.</p>
      ) : (
        <ul aria-label="달력 표시" className="flex flex-wrap gap-x-3 gap-y-1 pt-1.5 text-caption font-normal text-sub">
          {(
            [
              ["bg-navy", b.day.complete ? "모두 가능" : `응답한 ${b.day.n}명 모두 가능`],
              ["bg-sky", "1명 어려움"],
              ...(room.min_members ? [["bg-sky-light", `${room.min_members}명 이상 (최소 인원)`]] : []),
              ["bg-fill", room.min_members ? `${room.min_members}명 미만` : "2명 이상 어려움"],
            ] as [string, string][]
          ).map(([c, l]) => (
            <li key={l} className="flex items-center gap-1">
              <span aria-hidden className={`size-3 rounded-full ${c}`} />
              {l}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 달력 보기(모바일)에서 고른 날 한 줄 */
export function DayRow({ b, date, onClick }: { b: Board; date: DateStr; onClick: () => void }) {
  const f = dayFacts(b, date);
  const badge = badgeOf(b, f.ok.length);
  return (
    <button type="button" onClick={onClick} className={`${CARD} flex w-full items-center gap-2 px-3.5 py-3 text-left`}>
      <span className="min-w-0 flex-1">
        <span className="block text-subtitle font-bold">{dateLabel(date)}</span>
        <span className="block text-sm font-semibold">{headText(b, f)}</span>
        {f.no.length > 0 && <span className="block text-[13px] font-normal text-sub">어려운 멤버: {names(b.day, f.no)}</span>}
      </span>
      <Tag tone={badge.tone}>{badge.text}</Tag>
      <Icon name="forward" size={18} className="shrink-0 text-sub" />
    </button>
  );
}

const headText = (b: Board, f: ReturnType<typeof dayFacts>) =>
  b.view === "date" ? `날짜 기준 ${f.ok.length}명 가능` : f.start === null ? "함께할 수 있는 시간이 없어요" : `${hhmm(f.start)}~${endLabel(f.start + b.room.playtime_min)}`;

/** 시작 시간 고르기: 가장 많이 되는 시각 몇 개 + [다른 시간] */
export function StartChips({ b, date, value, onChange }: { b: Board; date: DateStr; value: number | null; onChange: (t: number) => void }) {
  const f = dayFacts(b, date);
  const chips = f.starts.filter((t, i, a) => a.length <= 4 || t % 60 === 0).slice(0, 6);
  const [open, setOpen] = useState(false);
  const at = b.time.startsOn(date);
  const rest = TIMES.filter((t) => at[t / 30].ok.length > 0 && !(date === today() && t < nowMin()));
  const chip = (t: number, sub?: string) => (
    <button key={t} type="button" aria-pressed={value === t} aria-label={sub ? `${hhmm(t)} 시작, ${sub}` : undefined} onClick={() => onChange(t)} className={`h-11 rounded-full px-4 text-sm font-bold ${value === t ? "bg-navy text-white" : "bg-surface shadow-[inset_0_0_0_1px_var(--color-border)]"}`}>
      {hhmm(t)}
      {sub && <span className={`ml-1 text-caption font-medium ${value === t ? "text-white/80" : "text-sub"}`}>{sub}</span>}
    </button>
  );
  if (!rest.length) return null;
  const shown = value === null || chips.includes(value) || open ? chips : [...chips, value];
  return (
    <div>
      <p className="pb-1.5 text-[13px] font-semibold">시작 시간</p>
      <div className="flex flex-wrap gap-1.5">
        {!open && shown.map((t) => chip(t))}
        {open && rest.map((t) => chip(t, `${at[t / 30].ok.length}명`))}
        {rest.some((t) => !chips.includes(t)) && (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="h-11 px-2 text-sm font-bold text-navy">
            {open ? "접기" : "다른 시간"}
          </button>
        )}
      </div>
    </div>
  );
}

/** 그날 가장 많은 사람이 함께 되는 시간. 혼자만 되는 시간은 치지 않음 */
const togetherOn = (b: Board, date: DateStr) => mostOverlap(b.room.room_members.filter((m) => m.submitted_at).map((m) => ({ id: m.user_id, bars: barsOf(b, m.user_id, date) })));

/** 멤버별 시간 위에 먼저 보이는 답: 언제 함께 되는지 */
function Together({ b, spans }: { b: Board; spans: Overlap[] }) {
  if (b.day.n < 2) return null;
  if (!spans.length) return <p className="rounded-lg bg-fill px-3.5 py-3 text-sm font-semibold">두 명 이상 겹치는 시간이 없어요</p>;
  const n = spans[0].ids.length;
  const all = n === b.day.n;
  const short = b.own === "time" && spans.every((s) => s.end - s.start < b.room.playtime_min);
  return (
    <div className="rounded-lg bg-lime px-3.5 py-3">
      <p className="text-[13px] font-medium">{all ? (b.day.complete ? `${n}명 모두 되는 시간` : `응답한 ${n}명이 모두 되는 시간`) : `가장 많이 되는 시간 (${n}명)`}</p>
      <ul className="mt-0.5 flex flex-wrap gap-x-5 gap-y-1">
        {spans.slice(0, 3).map((s) => (
          <li key={s.start}>
            <span className="block whitespace-nowrap text-title2">{windowLabel(s.start, s.end)}</span>
            {!all && <span className="block text-caption font-normal">어려운 멤버: {names(b.day, b.day.submitted.filter((u) => !s.ids.includes(u)))}</span>}
          </li>
        ))}
      </ul>
      {spans.length > 3 && <p className="text-caption font-normal">이 밖에 {spans.length - 3}번 더 있어요</p>}
      {short && <p className="mt-0.5 text-caption font-normal">플레이 시간 {durationLabel(b.room.playtime_min)}보다 짧아요.</p>}
    </div>
  );
}

/** 멤버별 가능 시간 띠. 함께 되는 시간만 진하게. 이 방에 낸 시간만 보이고 일정 내용은 보이지 않음 */
function Timeline({ b, me, date, spans, start }: { b: Board; me: string; date: DateStr; spans: Overlap[]; start: number | null }) {
  const rows = b.room.room_members.map((m) => ({ m, bars: m.submitted_at ? barsOf(b, m.user_id, date) : [] }));
  const all = rows.flatMap((r) => r.bars);
  const lo = Math.floor(Math.min(DAY_END, ...all.map((w) => w.start), start ?? DAY_END) / 60) * 60;
  const from = all.length ? lo : 0;
  const hi = Math.ceil(Math.max(from + 360, ...all.map((w) => w.end), all.length ? 0 : DAY_END) / 60) * 60;
  const at = (s: number, e: number) => ({ left: `${((s - from) / (hi - from)) * 100}%`, width: `${((e - s) / (hi - from)) * 100}%` });
  const step = hi - from > 960 ? 360 : hi - from > 540 ? 240 : 120;
  const ticks: number[] = [];
  for (let t = Math.ceil(from / step) * step; t < hi - 60; t += step) ticks.push(t);
  return (
    <div>
      <div className="relative flex flex-col gap-1.5 py-1">
        <div aria-hidden className="absolute inset-y-0 left-[74px] right-0">
          {ticks.map((t) => (
            <span key={t} className="absolute inset-y-0 w-px bg-line" style={{ left: at(t, t).left }} />
          ))}
          {spans.map((s) => (
            <span key={s.start} className="absolute inset-y-0 rounded-xs bg-lime" style={at(s.start, s.end)} />
          ))}
        </div>
        {rows.map(({ m, bars }) => {
          const name = b.day.names.get(m.user_id) ?? "멤버";
          const none = !m.submitted_at ? "아직 응답 전" : b.day.isUnset(m.user_id, date) ? STATUS_NAME.unset : STATUS_NAME.none;
          return (
            <div key={m.user_id} role="img" aria-label={`${name} ${bars.length ? bars.map((w) => windowLabel(w.start, w.end)).join(", ") : none}`} className="relative flex items-center gap-2">
              <span className="w-[66px] shrink-0 truncate text-[13px] font-semibold">{m.user_id === me ? `${name}(나)` : name}</span>
              <span className="relative h-6 flex-1">
                {bars.map((w) => (
                  <span key={w.start} className="absolute inset-y-[5px] rounded-2xs bg-sky" style={at(w.start, w.end)} />
                ))}
                {spans.map((s) => s.ids.includes(m.user_id) && <span key={s.start} className="absolute inset-y-[5px] bg-navy" style={at(s.start, s.end)} />)}
                {!bars.length && <span className="absolute left-0 top-1 rounded-2xs bg-fill px-2 text-caption font-normal leading-4 text-gray-text">{none}</span>}
              </span>
            </div>
          );
        })}
        {start !== null && (
          <div aria-hidden className="pointer-events-none absolute inset-y-0 left-[74px] right-0">
            <span className="absolute inset-y-0 rounded-xs border-2 border-ink" style={at(start, start + b.room.playtime_min)} />
          </div>
        )}
      </div>
      <div aria-hidden className="relative ml-[74px] h-4">
        {ticks.map((t) => (
          <span key={t} className="absolute whitespace-nowrap text-caption font-normal text-sub" style={{ left: at(t, t).left }}>
            {t === DAY_END ? "다음 날" : `${(t % DAY_END) / 60}시`}
          </span>
        ))}
      </div>
      {all.length > 0 && (
        <ul aria-label="시간 표시" className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-caption font-normal text-sub">
          {[...(spans.length ? [["bg-navy", spans[0].ids.length === b.day.n ? (b.day.complete ? "모두 되는 시간" : `응답한 ${b.day.n}명 모두 되는 시간`) : "가장 많이 되는 시간"]] : []), ["bg-sky", "되는 시간"], ...(start !== null ? [["border-2 border-ink", "고른 시간"]] : [])].map(([c, l]) => (
            <li key={l} className="flex items-center gap-1">
              <span aria-hidden className={`size-3 rounded-2xs ${c}`} />
              {l}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
const DAY_END = 1440;

/** 그날 자세히: 되는 사람 → 시작 시간 → 멤버별 시간 → 내 응답 */
export function DayInfo({ b, src, me, date, start, onStart, onOff, onEdit, onRecheck, title = true }: { b: Board; src: DaysSource; me: string; date: DateStr; start: number | null; onStart: (t: number) => void; onOff?: () => void; onEdit?: () => void; /** 방장: 어려운 사람에게 이때 되는지 물어보기 */ onRecheck?: (start: number | null) => void; title?: boolean }) {
  const f = dayFacts(b, date, start);
  const spans = togetherOn(b, date);
  const badge = badgeOf(b, f.ok.length);
  const wait = waitingOf(b.room.room_members.length, b.day.n, b.day.total);
  const over = b.view === "date" && b.own === "time" && f.best.length < f.byDay.length;
  const play = durationLabel(b.room.playtime_min);
  const mine = src.submitted ? dayView(src, {}, date) : null;
  const sub = over
    ? f.best.length < 2
      ? `날짜로는 ${f.byDay.length}명이 되지만, ${play}을 함께할 수 있는 시간은 없어요.`
      : `날짜로는 ${f.byDay.length}명이 되지만, 같은 시간에 ${play}을 함께할 수 있는 사람은 최대 ${f.best.length}명이에요.`
    : wait.answer || wait.seats
      ? `${[wait.answer ? `참여한 ${wait.answer}명이 아직 응답 전이에요.` : "", wait.seats ? `아직 ${wait.seats}명이 더 들어올 수 있어요.` : ""].filter(Boolean).join(" ")} 결과가 달라질 수 있어요.`
      : "";
  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="flex items-center gap-2">
          {title ? <h2 className="flex-1 text-title2">{dateLabel(date)}</h2> : <p className="flex-1 text-subtitle font-bold">{headText(b, f)}</p>}
          <Tag tone={badge.tone}>{badge.text}</Tag>
        </div>
        {title && <p className="mt-1.5 text-subtitle font-bold">{headText(b, f)}</p>}
        {sub && <p className="mt-0.5 text-[13px] leading-normal text-sub">{sub}</p>}
        {f.no.length > 0 && (
          <p className="mt-0.5 text-[13px] text-sub">
            어려운 멤버: <b className="text-ink">{names(b.day, f.no)}</b>
          </p>
        )}
        {f.unset.length > 0 && (
          <p className="mt-0.5 text-[13px] text-sub">
            아직 안 정함: <b className="text-ink">{names(b.day, f.unset)}</b>
          </p>
        )}
      </div>
      {b.view === "time" && f.start !== null && <StartChips key={date} b={b} date={date} value={f.start} onChange={onStart} />}
      <Together b={b} spans={spans} />
      {onRecheck && <RecheckAsk b={b} date={date} start={start ?? f.start} onOpen={() => onRecheck(start ?? f.start)} />}
      <div>
        <p className="pb-1 text-[13px] font-semibold">멤버별 가능 시간</p>
        <Timeline b={b} me={me} date={date} spans={spans} start={b.view === "time" ? f.start : null} />
        <p className="mt-1.5 text-caption font-normal text-sub">이 모임에 낸 가능 시간만 보여요. 서로의 일정 내용은 보이지 않아요.</p>
      </div>
      {mine && (
        <div className="flex items-center gap-1 border-t border-line pt-2">
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] text-sub">내 응답</span>
            <span className="block text-sm font-semibold">{mine.free.length ? mine.free.map((w) => windowLabel(w.start, w.end)).join(", ") : STATUS_NAME[mine.status]}</span>
          </span>
          {onOff && mine.status !== "none" && (
            <button type="button" onClick={onOff} className="h-11 px-2 text-sm font-bold">
              이 날짜 불가
            </button>
          )}
          {onEdit && (
            <button type="button" onClick={onEdit} className="h-11 px-2 text-sm font-bold text-navy">
              수정
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** 날짜 상세 아래 행동: 방장은 확정, 나머지는 안내 */
export function DayAction({ b, isHost, hostName, date, start, onConfirm }: { b: Board; isHost: boolean; hostName: string; date: DateStr; start: number | null; onConfirm: () => void }) {
  const f = dayFacts(b, date, start);
  const hint = (text: ReactNode) => <p className="text-center text-[13px] text-sub">{text}</p>;
  if (!isHost) return hint(`방장 ${hostName}님이 일정을 확정해요.`);
  if (!b.day.ready) return hint("모두 응답하면 확정할 수 있어요.");
  const all = f.ok.length === b.day.n;
  return (
    <Button size="lg" block variant={all ? "primary" : "soft"} onClick={onConfirm}>
      {all ? "이 일정으로 확정하기" : "그래도 이날로 확정하기"}
    </Button>
  );
}
