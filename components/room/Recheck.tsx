"use client";

import { useState } from "react";
import Wheel, { WheelPanel } from "@/components/calendar/Wheel";
import Button from "@/components/common/Button";
import Checkbox from "@/components/common/Checkbox";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import { memberName } from "@/lib/room";
import { askable, askedId, isOpen, recheckName, recheckWhen, type Recheck } from "@/lib/roomCare";
import { occupiedOn, type EventRow } from "@/lib/schedule";
import { dateLabel, endLabel, hhmm, nowMin, today, type DateStr } from "@/lib/time";
import { CARD, names, Note } from "./RoomParts";
import { missing, type Board } from "./useBoard";

const HOURS = Array.from({ length: 24 }, (_, i) => `${i}시`);
const MINUTES = ["00분", "30분"];

/** 받은 사람: 방장이 이때 되는지 물었을 때. 답하기 전에는 응답이 바뀌지 않음 */
export function RecheckCard({ r, hostName, events, busy, onAnswer, onOther }: { r: Recheck; hostName: string; events: EventRow[]; busy: boolean; onAnswer: (a: "yes" | "no") => void; onOther: () => void }) {
  const end = r.start_min + r.playtime_min;
  // 확정된 다른 모임은 겹칠 수 없어서 서버가 거절함. 여기서는 내 개인 일정만 알려 줌
  const hits = [...new Map(occupiedOn(events.filter((e) => e.kind === "personal"), r.date).filter((o) => o.from < end && o.to > r.start_min).map((o) => [o.event.id, o])).values()];
  return (
    <section aria-label="받은 재조율 요청" className="flex flex-col gap-3 rounded-xl bg-surface px-4 py-3.5 shadow-[inset_0_0_0_2px_var(--color-navy)]">
      <div>
        <p className="text-[13px] text-sub">{hostName}님이 이때 되는지 다시 물었어요</p>
        <p className="mt-0.5 text-title2">{recheckWhen(r)}</p>
        <p className="mt-1 text-[13px] leading-normal text-sub">
          {hits.length
            ? `내 일정 ${hits.slice(0, 2).map((o) => `"${o.event.title || "일정"}"`).join(", ")}${hits.length > 2 ? ` 외 ${hits.length - 2}개` : ""}와 겹쳐요. 된다고 하면 일정은 그대로 두고 이 모임에서만 되는 시간으로 바꿔요.`
            : "된다고 하면 이 모임의 내 응답에 이 시간만 더해요. 방장에게는 답만 보여요."}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" block disabled={busy} onClick={() => onAnswer("no")}>
          어려워요
        </Button>
        <Button block loading={busy} onClick={() => onAnswer("yes")}>
          돼요
        </Button>
      </div>
      <button type="button" disabled={busy} onClick={onOther} className="-my-1.5 h-11 text-sm font-bold text-navy">
        다른 시간 고르기
      </button>
    </section>
  );
}

/** 방장: 보낸 요청과 답 */
export function RecheckList({ b, list, busy, onDay, onCancel }: { b: Board; list: Recheck[]; busy: boolean; onDay: (d: DateStr) => void; onCancel: (r: Recheck) => void }) {
  const rows = list.filter((r) => r.status !== "closed" && r.date >= today()).sort((x, y) => Number(isOpen(y)) - Number(isOpen(x)) || y.created_at.localeCompare(x.created_at));
  const [more, setMore] = useState(false);
  if (!rows.length) return null;
  return (
    <section aria-label="보낸 재조율 요청" className="flex flex-col gap-2">
      <h2 className="text-subtitle font-bold">다시 물어본 일정</h2>
      <ul className={`${CARD} px-3.5`}>
        {(more ? rows : rows.slice(0, 3)).map((r) => {
          const name = b.day.names.get(askedId(r)) ?? "멤버";
          return (
            <li key={r.id} className="flex min-h-14 items-center gap-1 border-t border-line first:border-0">
              <button type="button" onClick={() => onDay(r.date)} className="min-w-0 flex-1 py-2.5 text-left">
                <span className="block text-body font-bold">
                  {name}님 · {recheckName(r)}
                </span>
                <span className="block text-[13px] text-sub">{recheckWhen(r)}</span>
              </button>
              {isOpen(r) && (
                <button type="button" disabled={busy} aria-label={`${name}님에게 보낸 요청 취소`} onClick={() => onCancel(r)} className="h-11 shrink-0 px-2 text-sm font-bold text-sub">
                  취소
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length > 3 && !more && (
        <button type="button" onClick={() => setMore(true)} className="h-11 text-sm font-bold text-navy">
          {rows.length - 3}개 더 보기
        </button>
      )}
    </section>
  );
}

/** 그날 그 시각에 어려운 사람 중 새로 물어볼 수 있는 사람 */
function targets(b: Board, date: DateStr, start: number) {
  const time = b.own === "time";
  const ok = time ? b.time.startsOn(date)[start / 30].ok : b.day.startsOn(date)[0].ok;
  const m = missing(b.day, date, ok);
  const cant = [...m.no, ...m.unset];
  return { cant, can: askable(b.room, b.room.room_members, b.data.rechecks, date, time ? start : 0, cant).map((x) => x.user_id) };
}

/** 날짜 상세에서 방장에게만. 어려운 사람이 있으면 보임 */
export function RecheckAsk({ b, date, start, onOpen }: { b: Board; date: DateStr; start: number | null; onOpen: () => void }) {
  const at = start ?? b.room.pref_start ?? 19 * 60;
  const { cant, can } = targets(b, date, at % 1440);
  if (!cant.length || date < today()) return null;
  const waiting = b.data.rechecks.filter((r) => isOpen(r) && cant.includes(askedId(r)));
  return (
    <div className="flex flex-col gap-1">
      {can.length > 0 && (
        <Button block variant="soft" onClick={onOpen}>
          {can.length === 1 ? `${names(b.day, can)}님에게 이날 되는지 물어보기` : `어려운 ${can.length}명에게 이날 되는지 물어보기`}
        </Button>
      )}
      {waiting.length > 0 && <p className="text-center text-[13px] text-sub">{names(b.day, waiting.map(askedId))}님의 답을 기다리고 있어요</p>}
    </div>
  );
}

/** 방장: 누구에게 어느 시간을 물을지 고르고 보냄 */
export function RecheckSheet({ b, date, start: from, onSend, onClose }: { b: Board; date: DateStr; start: number | null; onSend: (start: number, who: string[]) => Promise<void>; onClose: () => void }) {
  const time = b.own === "time";
  const [start, setStart] = useState(() => (from ?? b.room.pref_start ?? 19 * 60) % 1440);
  const [change, setChange] = useState(false);
  const [off, setOff] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const { can, cant } = targets(b, date, start);
  const who = can.filter((u) => !off.includes(u));
  const past = time && date === today() && start < nowMin();
  const guests = b.room.room_members.filter((m) => m.guest && who.includes(m.user_id));
  return (
    <Sheet
      open
      onClose={onClose}
      title="이때 되는지 물어보기"
      footer={
        <Button
          size="lg"
          block
          loading={busy}
          disabled={!who.length || past}
          onClick={async () => {
            setBusy(true);
            await onSend(time ? start : 0, who);
            setBusy(false);
          }}
        >
          {past ? "이미 지난 시간이에요" : who.length ? `${who.length}명에게 물어보기` : can.length ? "물어볼 사람을 골라 주세요" : "물어볼 사람이 없어요"}
        </Button>
      }
    >
      <h3 className="text-title2">
        {dateLabel(date)}
        {time && (
          <span className="flex flex-wrap items-center gap-x-1">
            <span aria-live="polite">
              {hhmm(start)}~{endLabel(start + b.room.playtime_min)}
            </span>
            <button type="button" aria-expanded={change} onClick={() => setChange(!change)} className="flex h-11 items-center px-2 text-sm font-bold text-navy">
              {change ? "접기" : "시간 변경"}
              <Icon name="down" size={16} className={change ? "rotate-180" : ""} />
            </button>
          </span>
        )}
      </h3>
      {change && (
        <WheelPanel>
          <Wheel label="시작 시" items={HOURS} index={Math.floor(start / 60)} onPick={(i) => setStart(i * 60 + (start % 60))} />
          <Wheel label="시작 분" items={MINUTES} index={start % 60 ? 1 : 0} onPick={(i) => setStart(start - (start % 60) + i * 30)} />
        </WheelPanel>
      )}
      <ul className="py-2">
        {b.room.room_members
          .filter((m) => can.includes(m.user_id))
          .map((m) => (
            <li key={m.user_id}>
              <Checkbox checked={!off.includes(m.user_id)} onChange={(e) => setOff((o) => (e.target.checked ? o.filter((x) => x !== m.user_id) : [...o, m.user_id]))}>
                <b>{memberName(m.profiles)}</b>
                {m.guest && <span className="text-sub"> 게스트</span>}
              </Checkbox>
            </li>
          ))}
        {!can.length && <li className="py-3 text-[13px] text-sub">{cant.length ? "어려운 사람에게는 이미 물어봤어요." : "이 시간에는 응답한 사람이 모두 돼요."}</li>}
      </ul>
      <div className="flex flex-col gap-2">
        <Note>답이 오기 전까지 응답은 바뀌지 않고, 된다고 해도 자동으로 확정되지 않아요. {time ? "이 시작 시간이" : "이날이"} 지나면 답할 수 없어요. 같은 시간은 한 번만, 한 사람에게 하루 세 번까지 물을 수 있어요.</Note>
        {guests.length > 0 && <Note tone="keep">게스트에게는 알림이 가지 않아요. 초대 링크를 다시 열어 답해 달라고 알려 주세요.</Note>}
      </div>
    </Sheet>
  );
}
