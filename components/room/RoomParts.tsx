"use client";

import type { ReactNode } from "react";
import type { RoomCalc } from "@/lib/room";
import type { RoomData } from "./useRoomData";

export type PaneProps = {
  data: RoomData;
  guestSave?: (map: import("@/lib/schedule").SlotMap) => Promise<void>;
  calc: RoomCalc;
  me: string;
  isHost: boolean;
  reload: () => Promise<void>;
  onKick: (userId: string, name: string) => void;
  /** 멤버 이름을 누르면 멤버 창 (친구 신청·차단·내보내기) */
  onMember: (userId: string) => void;
};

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
