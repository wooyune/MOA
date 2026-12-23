"use client";

import { useState } from "react";
import BaseSheet from "@/components/avail/BaseSheet";
import Button from "@/components/common/Button";
import Skeleton from "@/components/common/Skeleton";
import { hasHome, hasRoutine, MODE_NAME, STATUS_NAME, windowLabel, type HomeAvail } from "@/lib/avail";
import { countDays, dayView, fitStarts, roomSpan, type DaysSource, type DayView } from "@/lib/roomDays";
import { dateLabel, durationLabel } from "@/lib/time";

export type FirstKind = "home" | "partial" | "direct";

/** 홈에서 불러올 값이 있는지: 평소 시간 / 날짜 며칠만 / 없음 */
export function firstKind(src: DaysSource): FirstKind {
  const { home, mode, room } = src;
  const from = roomSpan(room)[0];
  if (src.guest || !home || !from || !hasHome(home, mode, from, room.range_end)) return "direct";
  return hasRoutine(home.routine[mode]) ? "home" : "partial";
}

/** 첫 응답 카드. 불러온 값은 [응답 제출]을 눌러야 제출됨 */
export default function FirstCard({ src, home, failed, onRetry, onEdit }: { src: DaysSource; home: HomeAvail | null; failed: boolean; onRetry: () => void; onEdit: () => void }) {
  const [base, setBase] = useState<"edit" | "paste" | null>(null);
  const { mode, guest, room } = src;
  const card = "flex flex-col gap-3 rounded-xl bg-surface px-4 py-[18px] shadow-[inset_0_0_0_2px_var(--color-navy)]";
  const head = (title: string, text: string) => (
    <div>
      <h2 className="text-subtitle font-bold">{title}</h2>
      <p className="mt-1 text-[13px] leading-normal text-sub">{text}</p>
    </div>
  );
  if (guest) return <section className={card}>{head("되는 날을 골라 주세요", "이 모임에만 쓰여요. 홈 캘린더나 회원 정보와는 연결되지 않아요.")}</section>;
  if (!home)
    return failed ? (
      <section className={card}>
        {head("모임 가능일을 불러오지 못했어요", "인터넷 연결을 확인하고 다시 시도해 주세요.")}
        <Button variant="soft" onClick={onRetry}>
          다시 시도
        </Button>
      </section>
    ) : (
      <Skeleton className="h-44 w-full rounded-xl" />
    );
  const kind = firstKind(src);
  const span = roomSpan(room);
  const name = MODE_NAME[mode];
  const paste = mode === "offline" && hasRoutine(home.routine.online);
  const sheet = base && <BaseSheet mode={mode} paste={base === "paste"} onClose={() => setBase(null)} />;
  if (kind === "direct")
    return (
      <section className={card}>
        {head("이 모임에 언제 올 수 있나요?", `되는 ${room.use_time === false ? "날짜만" : "날짜와 시간만"} 고르면 돼요.${paste ? " 온라인 시간은 자동으로 넣지 않았어요." : ""}`)}
        <Button size="lg" onClick={onEdit}>
          이번 모임에서만 입력하기
        </Button>
        <div className="border-t border-line pt-2.5">
          <p className="text-[13px] text-sub">다음 {name} 모임에도 쓰려면</p>
          <div className="flex flex-col items-start">
            <button type="button" onClick={() => setBase("edit")} className="h-11 text-sm font-bold text-navy">
              평소 {name} 플레이 가능 시간 설정
            </button>
            {paste && (
              <button type="button" onClick={() => setBase("paste")} className="h-11 text-sm font-bold text-navy">
                온라인 설정 가져오기
              </button>
            )}
          </div>
        </div>
        {sheet}
      </section>
    );
  if (kind === "partial") {
    const own = home.days.filter((d) => d.mode === mode && span.includes(d.date)).sort((a, b) => a.date.localeCompare(b.date));
    return (
      <section className={card}>
        {head(`홈에서 정한 날짜가 ${own.length}일 있어요`, `정한 ${own.length}일만 제출돼요. 나머지는 '아직 안 정함'으로 남아요.`)}
        <ul className="max-h-56 overflow-y-auto text-sm">
          {own.map((d) => {
            const v = dayView(src, {}, d.date);
            return (
              <li key={d.date} className="flex min-h-10 items-center justify-between gap-3 border-t border-line">
                <b className="shrink-0">{dateLabel(d.date)}</b>
                <span className="text-right">{v.free.length ? v.free.map((w) => windowLabel(w.start, w.end)).join(", ") : STATUS_NAME[v.status]}</span>
              </li>
            );
          })}
        </ul>
        <Button variant="soft" onClick={onEdit}>
          다른 날짜 추가하기
        </Button>
      </section>
    );
  }
  // 플레이타임보다 짧은 날은 추천에 들어가지 않으니 불가능으로 셈
  const short = (v: DayView) => v.free.length > 0 && !fitStarts(v.free, room.playtime_min).length;
  const views = new Map(span.map((d) => [d, dayView(src, {}, d)]));
  const tight = [...views.values()].filter(short).length;
  const n = countDays((d) => (short(views.get(d)!) ? { ...views.get(d)!, status: "none" } : views.get(d)!), span);
  return (
    <section className={card}>
      {head(`내 ${name} 가능일을 불러왔어요`, `이 모임 날짜 안에서 ${home.applyEvents ? "내 일정을" : "확정 모임을"} 빼고 계산했어요. 다른 멤버에게는 일정 내용이 보이지 않아요.`)}
      <Stats
        rows={[
          ["bg-lime", `${n.ok}일`, "참여 가능"],
          ["bg-sky-light", `${n.part}일`, "일부 시간만"],
          ["bg-fill", `${n.none}일`, "불가능"],
        ]}
      />
      {tight > 0 && <p className="text-[13px] leading-normal text-sub">이 중 {tight}일은 되는 시간이 플레이타임 {durationLabel(room.playtime_min)}보다 짧아서 불가능으로 셌어요.</p>}
      <Button variant="soft" onClick={onEdit}>
        내 가능일 확인하고 수정하기
      </Button>
    </section>
  );
}

export function Stats({ rows }: { rows: [string, string, string][] }) {
  return (
    <div className="flex gap-2">
      {rows.map(([bg, v, l]) => (
        <span key={l} className={`flex min-w-0 flex-1 flex-col items-center rounded-lg px-1 py-2.5 ${bg}`}>
          <b className="text-title2">{v}</b>
          <span className="text-caption font-normal">{l}</span>
        </span>
      ))}
    </div>
  );
}

