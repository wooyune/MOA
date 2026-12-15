"use client";

import type { ReactNode } from "react";
import Icon from "@/components/common/Icon";
import { memberName, type RoomCalc } from "@/lib/room";
import type { RoomData } from "./useRoomData";

export type PaneProps = {
  data: RoomData;
  calc: RoomCalc;
  me: string;
  isHost: boolean;
  reload: () => Promise<void>;
  onKick: (userId: string, name: string) => void;
};

/** 참여자 칩: 기입 완료 하늘색, 미기입 회색. 방장은 왕관, 방장에게는 다른 사람 옆 x(내보내기) */
export function MemberChips({ data, me, isHost, onKick, readOnly }: Pick<PaneProps, "data" | "me" | "isHost" | "onKick"> & { readOnly?: boolean }) {
  const members = data.room.room_members;
  const done = members.filter((m) => m.submitted_at).length;
  return (
    <section aria-label="참여자" className="flex flex-col gap-2">
      <p className="text-caption font-semibold text-sub">
        참여자 {members.length}명 · {done}명 기입
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {members.map((m) => {
          const name = memberName(m.profiles);
          const host = m.user_id === data.room.host_id;
          return (
            <li
              key={m.user_id}
              className={`flex h-8 items-center gap-1 rounded-full pl-3 text-[13px] font-semibold ${m.submitted_at ? "bg-sky-light text-ink" : "bg-fill text-gray-text"} ${isHost && !readOnly && m.user_id !== me ? "pr-1" : "pr-3"}`}
            >
              {host && <Icon name="crown" size={13} className="text-navy" label="방장" />}
              {name}
              {m.user_id === me && <span className="text-sub">(나)</span>}
              {isHost && !readOnly && m.user_id !== me && (
                <button type="button" aria-label={`${name}님 내보내기`} onClick={() => onKick(m.user_id, name)} className="flex size-7 items-center justify-center rounded-full text-sub">
                  <Icon name="close" size={14} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 모바일 맨 아래 주 버튼 자리 (모임방 상세는 하단 탭 대신 씀). PC에서는 흐름 안에 둠 */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <>
      <div aria-hidden className="h-[calc(76px+env(safe-area-inset-bottom))] shrink-0 md:hidden" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-cream px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 md:static md:z-auto md:mt-6 md:border-0 md:bg-transparent md:px-0 md:pb-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 md:items-end">{children}</div>
      </div>
    </>
  );
}

/** 칸 오른쪽 위 "-1" 배지 */
export function MinusBadge() {
  return <span className="rounded-xs bg-navy px-1 py-px text-[10px] font-extrabold leading-tight text-lime">-1</span>;
}
