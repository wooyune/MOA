"use client";

import type { ReactNode } from "react";
import Icon from "@/components/common/Icon";
import { memberName, type MemberRow, type RoomCalc } from "@/lib/room";
import { toDateStr, today } from "@/lib/time";

export const CARD = "rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]";

/** 모바일 맨 아래 주 버튼 자리 (모임방 상세는 하단 탭 대신 씀). PC에서는 부르는 쪽이 자리를 정함 */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <>
      <div aria-hidden className="h-[calc(76px+env(safe-area-inset-bottom))] shrink-0" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3">{children}</div>
    </>
  );
}

const TAG = { sky: "bg-sky-light text-ink", navy: "bg-navy text-white", fill: "bg-fill text-ink", lime: "bg-lime text-ink", mid: "bg-sky text-ink", gray: "bg-fill text-gray-text", line: "bg-surface text-sub shadow-[inset_0_0_0_1px_var(--color-border)]" };
export type TagTone = keyof typeof TAG;
export function Tag({ tone, children }: { tone: TagTone; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-1 text-caption font-bold ${TAG[tone]}`}>{children}</span>;
}

/** 카드 안 한 줄. onClick이 있으면 버튼 */
export function Line({ title, sub, aside, onClick, disabled, label, danger }: { title: ReactNode; sub?: ReactNode; aside?: ReactNode; onClick?: () => void; disabled?: boolean; label?: string; danger?: boolean }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className={`block text-body font-bold ${danger ? "text-danger-text" : ""}`}>{title}</span>
        {sub && <span className="block text-[13px] font-normal leading-normal text-sub">{sub}</span>}
      </span>
      {aside}
      {onClick && <Icon name="forward" size={18} className="shrink-0 text-sub" />}
    </>
  );
  const cls = "flex min-h-14 w-full items-center gap-2 border-t border-line py-2.5 text-left first:border-t-0";
  return onClick ? (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={cls}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Note({ children, tone = "routine" }: { children: ReactNode; tone?: "routine" | "keep" }) {
  return <p className={`rounded-xl px-3.5 py-2.5 text-[13px] leading-normal ${tone === "keep" ? "bg-keep-light" : "bg-routine"}`}>{children}</p>;
}

export function Pairs({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="flex flex-col gap-1.5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex gap-3">
          <dt className="w-[72px] shrink-0 text-sub">{k}</dt>
          <dd className="min-w-0 flex-1 font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export const names = (calc: RoomCalc, ids: string[]) => ids.map((u) => calc.names.get(u) ?? "멤버").join(", ");

/** 총원이 덜 찬 방을 확정할 때: 확정 뒤에 오는 사람은 무엇이 다른지 안내. 다 찼으면 빈 문자열 */
export const shortText = (calc: RoomCalc, joined: number) =>
  joined < calc.total ? `정한 ${calc.total}명 중 ${joined}명만 들어왔어요. 지금 참여한 회원의 캘린더에만 자동으로 들어가요. 확정한 뒤에 들어온 회원은 캘린더에 자동으로 들어가지 않고, 게스트는 새로 들어올 수 없어요. 더 올 사람이 있으면 먼저 초대해 주세요.` : "";

/** 응답 전인 사람들과, 오늘 아직 응답 요청을 보내지 않은 회원 */
export function pendingOf(members: MemberRow[], me: string) {
  const list = members.filter((m) => !m.submitted_at);
  const fresh = list.filter((m) => !m.guest && m.user_id !== me && (!m.reminded_at || toDateStr(new Date(m.reminded_at)) < today()));
  const onlyMe = list.length === 1 && list[0].user_id === me;
  const who = list.length > 2 ? `${list.length}명이` : onlyMe ? "나만" : `${list.map((m) => memberName(m.profiles)).join(", ")}님이`;
  return { list, fresh, text: list.length ? `${who} 아직 응답 전이에요` : "모두 응답했어요" };
}
