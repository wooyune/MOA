"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Icon from "@/components/common/Icon";
import { reportFail } from "@/lib/report";
import { CONFIRM_LATER_DAYS, toConfirm, type LaterMap } from "@/lib/roomCare";
import { fetchHostedOpen, type HostedOpen } from "@/lib/rooms";
import { useSession } from "@/lib/session";
import { addDays, today } from "@/lib/time";

const MAX = 2;
/** [나중에]를 누른 방과 다시 보일 날. 이 기기에만 */
const laterKey = (me: string) => `moa:confirm-later:${me}`;
const readLater = (me: string): LaterMap => {
  try {
    return JSON.parse(localStorage.getItem(laterKey(me)) ?? "{}") ?? {};
  } catch {
    return {};
  }
};

/** 홈 맨 위: 정원이 차고 모두 응답했는데 아직 확정하지 않은 내 방. 방장에게만. 알림을 못 봐도 알 수 있게 */
export default function ConfirmCard() {
  const me = useSession().user!.id;
  const [rooms, setRooms] = useState<HostedOpen[]>([]);
  const [later, setLater] = useState<LaterMap>({});

  useEffect(() => {
    let gone = false;
    const load = () => {
      if (document.hidden) return;
      fetchHostedOpen(me).then(
        (r) => {
          if (gone) return;
          setLater(readLater(me));
          setRooms(r);
        },
        // 못 불러와도 홈은 그대로 써요
        (e) => reportFail("home", "load", e),
      );
    };
    load();
    document.addEventListener("visibilitychange", load);
    window.addEventListener("online", load);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener("online", load);
    };
  }, [me]);

  const list = toConfirm(rooms, later, today());
  if (!list.length) return null;

  const hide = () => {
    const until = addDays(today(), CONFIRM_LATER_DAYS);
    const next = { ...later, ...Object.fromEntries(list.map((r) => [r.id, until])) };
    localStorage.setItem(laterKey(me), JSON.stringify(next));
    setLater(next);
  };

  return (
    <section aria-label="확정을 기다리는 모임" className="rounded-xl bg-lime px-3.5 pb-3.5 pt-1.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 text-body font-bold">모두 응답했어요. 날짜를 확정해 주세요</h2>
        <button type="button" onClick={hide} className="-mr-2 h-11 shrink-0 px-2 text-[13px] font-semibold text-sub">
          나중에
        </button>
      </div>
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {list.slice(0, MAX).map((r) => (
          <li key={r.id}>
            <Link href={`/rooms/${r.id}`} className="flex min-h-[52px] items-center gap-2 rounded-lg bg-surface px-3.5 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{r.name}</span>
                <span className="block text-caption font-normal text-sub">{r.people}명 모두 응답 · 추천 일정 보기</span>
              </span>
              <Icon name="forward" size={18} className="shrink-0 text-navy" />
            </Link>
          </li>
        ))}
      </ul>
      {list.length > MAX && (
        <Link href="/rooms" className="-mb-2 mt-1 flex h-11 items-center justify-center text-[13px] font-bold text-navy">
          모임방 {list.length - MAX}개 더 보기
        </Link>
      )}
    </section>
  );
}
