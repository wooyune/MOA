"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import MonthCalendar from "@/components/calendar/MonthCalendar";
import { errorText } from "@/lib/data";
import { memberName, startRangeLabel, windowsOn, type Candidate, type DayStat } from "@/lib/room";
import { rpc } from "@/lib/supabase/client";
import { dateLabel, durationLabel, endLabel, hhmm, monthStart, shortDate, today, TIMES, type DateStr } from "@/lib/time";
import { BottomBar, MemberChips, MinusBadge, type PaneProps } from "./RoomParts";

/** R-04 모임방 상세: 현황과 확정 */
export default function RoomStatus(props: PaneProps & { onEdit: () => void }) {
  const { data, calc, isHost, reload, onEdit } = props;
  const { room } = data;
  const t = today();
  const [month, setMonth] = useState(monthStart(room.range_start > t ? room.range_start : t <= room.range_end ? t : room.range_start));
  const [day, setDay] = useState<DateStr | null>(null);
  const [cands, setCands] = useState(false);
  const [confirm, setConfirm] = useState<{ date: DateStr; start: number } | null>(null);
  const toast = useToast();

  const members = room.room_members;
  const allIn = calc.complete;
  const waitingJoin = calc.total - members.length; // 아직 안 들어온 자리
  const stats = [...calc.stats.values()].filter((s) => s.date >= t);
  const allGray = calc.n > 0 && stats.length > 0 && stats.every((s) => s.status === "low" || s.status === "none");

  const doConfirm = async () => {
    if (!confirm) return;
    try {
      await rpc("confirm_room", { p_room: room.id, p_date: confirm.date, p_start: confirm.start });
      setConfirm(null);
      setDay(null);
      setCands(false);
      toast("모임을 확정했어요");
      await reload();
    } catch (e) {
      toast(errorText(e, "확정하지 못했어요. 다시 시도해주세요."));
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4 pt-1 md:pt-4">
      <MemberChips {...props} />

      {!allIn && (
        <p className="rounded-xl bg-surface px-4 py-3 text-sm shadow-[0_0_0_1px_var(--color-line)]">
          <b>
            총원 {calc.total}명 중 {members.length}명 참여 · {calc.n}명 기입
          </b>
          <span className="block text-caption font-normal text-sub">
            {waitingJoin > 0 ? `${waitingJoin}명이 더 들어와야 해요. ` : ""}모두 들어와 시간을 넣으면 가능한 날짜와 추천 후보가 나와요.
          </span>
        </p>
      )}
      {allIn && (
        <div className="flex flex-col gap-2 rounded-xl bg-lime px-4 py-3 md:flex-row md:items-center">
          <p className="flex-1 text-sm font-bold">
            모두 시간을 넣었어요 · 추천 후보 {calc.candidates.length}개
          </p>
          <Button size="sm" onClick={() => setCands(true)}>
            {isHost ? "후보 보고 확정하기" : "후보 보기"}
          </Button>
        </div>
      )}

      <div className="md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)] md:gap-6">
        <div>
          <MonthCalendar
            size="lg"
            month={month}
            onMonthChange={setMonth}
            minMonth={monthStart(room.range_start)}
            maxMonth={monthStart(room.range_end)}
            showToday={false}
            selected={day}
            onSelect={(d) => {
              if (d < room.range_start || d > room.range_end || d < t) return;
              setDay(d);
            }}
            look={(d) => {
              const s = calc.stats.get(d);
              if (!s || d < t) return { disabled: true, className: "text-faint" };
              return dayLook(s);
            }}
          />
          <Legend />
          {allGray && (
            <p className="mt-3 rounded-xl bg-fill p-3 text-caption font-normal leading-normal text-gray-text">
              플레이타임({durationLabel(room.playtime_min)})만큼 겹치는 시간이 아직 없어요. 내 시간을 늘리거나 최소 인원을 줄여 보세요.
            </p>
          )}
        </div>
        {/* PC: 오른쪽에 추천 후보 */}
        <aside className="hidden md:block">
          {allIn ? (
            <div className="rounded-card bg-surface p-5 shadow-[0_0_0_1px_var(--color-line)]">
              <h2 className="pb-3 text-subtitle font-bold">추천 후보</h2>
              <CandidateRows calc={calc} playtime={room.playtime_min} onPick={(c) => (isHost ? setConfirm(c) : setDay(c.date))} />
            </div>
          ) : (
            <div className="rounded-card bg-surface p-5 text-caption font-normal leading-normal text-sub shadow-[0_0_0_1px_var(--color-line)]">
              총원 {calc.total}명이 모두 들어와 시간을 넣으면 여기에 추천 후보가 나와요.
              {waitingJoin > 0 ? ` 아직 ${waitingJoin}명이 더 들어와야 해요.` : ""} 날짜를 누르면 그날 누가 되는지 볼 수 있어요.
            </div>
          )}
        </aside>
      </div>

      <BottomBar>
        <Button size="lg" variant="soft" block onClick={onEdit} className="md:max-w-[320px]">
          <Icon name="pen" size={16} /> 내 시간 수정
        </Button>
      </BottomBar>

      {day && <DaySheet date={day} {...props} onClose={() => setDay(null)} onConfirm={(start) => setConfirm({ date: day, start })} />}

      <Sheet open={cands} onClose={() => setCands(false)} title="추천 후보">
        <p className="pb-3 text-[13px] text-sub">{isHost ? "후보를 누르면 그 시간으로 확정해요. 캘린더에서 다른 날을 골라도 돼요." : "확정은 방장만 할 수 있어요. 후보를 누르면 그날 누가 되는지 보여요."}</p>
        <CandidateRows
          calc={calc}
          playtime={room.playtime_min}
          onPick={(c) => {
            if (isHost) setConfirm(c);
            else {
              setCands(false);
              setDay(c.date);
            }
          }}
        />
      </Sheet>

      <Modal
        open={!!confirm}
        title={confirm ? `${dateLabel(confirm.date)} ${hhmm(confirm.start)} ~ ${endLabel(confirm.start + room.playtime_min, { short: true })}로 확정할까요?` : ""}
        description={`멤버 ${members.length}명의 캘린더에 일정이 들어가고 모임 확정 알림이 가요.`}
        actions={[{ label: "확정", onClick: doConfirm }]}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}

export function dayLook(s: DayStat) {
  switch (s.status) {
    case "all":
      return { className: "bg-navy text-white", label: "전원 가능" };
    case "minus1":
      return { className: "bg-sky text-ink", corner: <MinusBadge />, label: "1명만 안 됨" };
    case "enough":
      return { className: "bg-sky-light text-ink", marks: <span className="text-[10px] font-bold">{`${s.best}/${s.n}`}</span>, label: `${s.best}/${s.n}명 가능` };
    default:
      return { className: "bg-fill text-gray-text", label: s.best ? `${s.best}명 가능` : "되는 사람 없음" };
  }
}

function Legend() {
  const items: [string, string][] = [
    ["bg-navy", "전원 가능"],
    ["bg-sky", "1명만 안 됨"],
    ["bg-sky-light", "최소 인원 이상"],
    ["bg-fill", "부족"],
  ];
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 pt-2 text-caption font-normal text-sub">
      {items.map(([c, l]) => (
        <span key={l} className="flex items-center gap-1">
          <span className={`size-3 rounded-xs ${c}`} />
          {l}
        </span>
      ))}
    </p>
  );
}

function CandidateRows({ calc, playtime, onPick }: { calc: PaneProps["calc"]; playtime: number; onPick: (c: Candidate) => void }) {
  if (!calc.candidates.length) return <p className="py-4 text-center text-sm text-sub">모두 되는 시간이 없어요. 캘린더에서 직접 골라주세요.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {calc.candidates.map((c) => (
        <li key={c.date}>
          <button
            type="button"
            onClick={() => onPick(c)}
            className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left ${c.status === "all" ? "bg-surface shadow-[inset_0_0_0_1.5px_var(--color-navy)]" : "bg-surface shadow-[0_0_0_1px_var(--color-line)]"}`}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-body font-bold">
                {shortDate(c.date)} {hhmm(c.start)} ~ {endLabel(c.start + playtime, { short: true })}
              </span>
              {c.missing.length > 0 && <span className="block text-caption font-normal text-sub">못 오는 사람: {c.missing.join(", ")}</span>}
            </span>
            {c.status === "all" ? <span className="rounded-full bg-navy px-2 py-1 text-caption font-extrabold text-white">전원</span> : <MinusBadge />}
            <Icon name="forward" size={16} className="text-sub" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** 날짜 창: 그날 되는 시간대와 사람. 방장은 시작 시간을 골라 확정 */
function DaySheet({ date, data, calc, isHost, onClose, onConfirm }: PaneProps & { date: DateStr; onClose: () => void; onConfirm: (start: number) => void }) {
  const { room } = data;
  const [picking, setPicking] = useState(false);
  const [start, setStart] = useState<number | null>(null);
  const s = calc.stats.get(date)!;
  const wins = windowsOn(calc, date, room.playtime_min);
  const starts = calc.startsOn(date);
  const t = today();
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  const members = room.room_members;
  const notIn = members.filter((m) => !m.submitted_at).map((m) => memberName(m.profiles));
  const okAt = (st: number | null) => (st === null ? [] : starts.find((x) => x.start === st)?.ok ?? []);
  const shownStart = start ?? s.start;
  const ok = okAt(shownStart);
  const okNames = ok.map((u) => calc.names.get(u)!);
  const noNames = calc.submitted.filter((u) => !ok.includes(u)).map((u) => calc.names.get(u)!);
  const badge = s.status === "all" ? "전원 가능" : s.status === "minus1" ? `-1 · ${s.best}/${s.n}명` : `${s.best}/${s.n}명`;

  return (
    <Sheet
      open
      onClose={onClose}
      title={picking ? `${dateLabel(date)} 확정` : dateLabel(date)}
      aside={<span className={`rounded-full px-2 py-1 text-caption font-extrabold ${s.status === "all" ? "bg-navy text-white" : s.status === "minus1" ? "bg-sky" : "bg-fill text-gray-text"}`}>{badge}</span>}
      footer={
        isHost ? (
          picking ? (
            <div className="flex flex-col gap-2">
              {start !== null && noNames.length > 0 && (
                <p className="rounded-lg bg-fill px-3 py-2 text-caption font-semibold text-danger-text">못 오는 사람: {noNames.join(", ")} · 그래도 확정할 수 있어요</p>
              )}
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setPicking(false)}>
                  뒤로
                </Button>
                <Button block disabled={start === null} onClick={() => start !== null && onConfirm(start)}>
                  {start === null ? "시작 시간을 골라 주세요" : `${hhmm(start)}에 확정하기`}
                </Button>
              </div>
            </div>
          ) : (
            <Button block onClick={() => setPicking(true)}>
              이 날로 확정
            </Button>
          )
        ) : undefined
      }
    >
      {picking ? (
        <div className="flex flex-col gap-3">
          <p className="text-caption font-normal text-sub">되는 사람이 가장 많은 시간은 굵게, 나머지는 흐리게 보여요.</p>
          <div className="grid grid-cols-4 gap-1.5">
            {TIMES.filter((m) => !(date === t && m < now)).map((m) => {
              const n = okAt(m).length;
              const best = n > 0 && n === s.best;
              const on = start === m;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setStart(m)}
                  className={`h-11 rounded-md text-sm ${on ? "bg-navy font-bold text-white" : best ? "bg-sky-light font-bold" : "bg-fill font-medium text-faint"}`}
                >
                  {hhmm(m)}
                </button>
              );
            })}
          </div>
          {start !== null && (
            <p className="text-body font-bold">
              확정할 시간 {hhmm(start)} ~ {endLabel(start + room.playtime_min, { short: true })}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <section>
            <h3 className="pb-2 text-[13px] font-semibold text-sub">게임을 시작할 수 있는 시간 (플레이 {durationLabel(room.playtime_min)})</h3>
            {wins.length === 0 ? (
              <p className="text-sm text-sub">이날은 플레이타임만큼 겹치는 시간이 없어요.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {wins.map((w) => (
                  <li key={w.start} className="flex items-center justify-between rounded-lg bg-fill px-3 py-2.5">
                    <span className="text-body font-bold">
                      {startRangeLabel({ from: w.start, to: w.end - room.playtime_min })}
                      <span className="ml-1.5 text-caption font-normal text-sub">~{endLabel(w.end, { short: true })}까지 플레이</span>
                    </span>
                    <span className={`text-caption font-bold ${w.ok.length === calc.total ? "text-navy" : "text-sub"}`}>
                      {w.ok.length}/{calc.total}명
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="flex flex-col gap-1.5 text-sm">
            {shownStart !== null && <p className="text-caption text-sub">{hhmm(shownStart)} 시작 기준</p>}
            <p>
              <b>되는 사람</b> <span className="text-sub">{okNames.join(", ") || "없음"}</span>
            </p>
            <p>
              <b>안 되는 사람</b> <span className="text-sub">{noNames.join(", ") || "없음"}</span>
            </p>
            {notIn.length > 0 && (
              <p>
                <b>아직 안 넣은 사람</b> <span className="text-sub">{notIn.join(", ")} ({notIn.length}명)</span>
              </p>
            )}
          </section>
        </div>
      )}
    </Sheet>
  );
}
