"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Chip from "@/components/common/Chip";
import EmptyState from "@/components/common/EmptyState";
import Fab from "@/components/common/Fab";
import Icon from "@/components/common/Icon";
import { SkeletonRow } from "@/components/common/Skeleton";
import { fetchMyRooms, type RoomWithMembers } from "@/lib/rooms";
import { useSession } from "@/lib/session";
import RoomListItem from "./RoomListItem";

type Filter = "all" | "talking" | "confirmed" | "past";
type Sort = "recent" | "soon";

/** R-01 모임방 목록 */
export default function RoomList() {
  const { user } = useSession();
  const me = user!.id;
  const [rooms, setRooms] = useState<RoomWithMembers[] | null>(null);
  const [past, setPast] = useState<RoomWithMembers[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [sortOpen, setSortOpen] = useState(false);

  useEffect(() => {
    fetchMyRooms().then(setRooms, () => setFailed(true));
  }, []);

  const openPast = () => {
    setFilter("past");
    if (!past)
      fetchMyRooms(true).then(
        (r) => setPast(r.sort((a, b) => (b.confirmed_date ?? b.created_at).localeCompare(a.confirmed_date ?? a.created_at))),
        () => setFailed(true),
      );
  };

  const list = useMemo(() => {
    if (filter === "past") return past ?? [];
    if (!rooms) return [];
    const startKey = (r: RoomWithMembers) => (r.confirmed_date ? `${r.confirmed_date}-${String(r.confirmed_start).padStart(4, "0")}` : "~");
    const todo = (r: RoomWithMembers) => !r.confirmed_date && !r.room_members.find((m) => m.user_id === me)?.submitted_at;
    let out = rooms.filter((r) => (filter === "all" ? true : filter === "talking" ? !r.confirmed_date : !!r.confirmed_date));
    const s: Sort = filter === "confirmed" ? "soon" : sort;
    out = [...out].sort((a, b) => {
      if (s === "soon") return startKey(a).localeCompare(startKey(b)) || b.created_at.localeCompare(a.created_at);
      // 최근 만든 순: 아직 안 열어 본 새 모임을 맨 위로
      if (todo(a) !== todo(b)) return todo(a) ? -1 : 1;
      return b.created_at.localeCompare(a.created_at);
    });
    return out;
  }, [rooms, past, filter, sort, me]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-2 md:px-6 md:pt-6">
      <div className="flex items-center gap-3 pb-3">
        <h1 className="text-title1">
          모임방 <span className="text-navy">{rooms?.length ?? ""}</span>
        </h1>
            {!!rooms?.length && (filter === "all" || filter === "talking") && (
              <div className="relative ml-auto">
                <Chip dropdown aria-expanded={sortOpen} onClick={() => setSortOpen((v) => !v)}>
                  {sort === "recent" ? "최근 만든 순" : "가까운 일정순"}
                </Chip>
                {sortOpen && (
                  <div role="menu" className="absolute right-0 top-11 z-30 w-[240px] rounded-xl bg-surface p-1.5 shadow-[0_14px_36px_rgba(31,42,68,0.2),0_0_0_1px_var(--color-line)]">
                    {(
                      [
                        ["recent", "최근 만든 순"],
                        ["soon", "가까운 일정순"],
                      ] as const
                    ).map(([k, l]) => (
                      <button
                        key={k}
                        type="button"
                        role="menuitemradio"
                        aria-checked={sort === k}
                        onClick={() => {
                          setSort(k);
                          setSortOpen(false);
                        }}
                        className={`flex h-11 w-full items-center justify-between rounded-md px-3 text-left text-body hover:bg-fill ${sort === k ? "font-bold text-navy" : ""}`}
                      >
                        {l}
                        {sort === k && <Icon name="check" size={16} />}
                      </button>
                    ))}
                    <p className="px-3 pb-2 pt-1 text-caption font-normal text-sub">최근 만든 순에서는 아직 안 열어 본 새 모임이 맨 위에 와요.</p>
                  </div>
                )}
              </div>
            )}
        <Link href="/rooms/new" className="hidden h-11 items-center gap-1 rounded-lg  bg-navy px-4 text-body font-bold text-white md:flex">
          <Icon name="plus" size={18} className="text-lime" /> 모임 만들기
        </Link>
      </div>
      {failed ? (
        <EmptyState title="모임방을 불러오지 못했어요" description="인터넷 연결을 확인하고 다시 시도해 주세요" action={<Chip onClick={() => location.reload()}>다시 시도</Chip>} />
      ) : !rooms ? (
        <div className="flex flex-col gap-2">
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      ) : rooms.length === 0 && filter !== "past" ? (
        <EmptyState
          title="아직 참여한 모임이 없어요"
          description="모임을 만들거나 친구에게 초대 링크를 받아보세요."
          action={
            <div className="flex flex-col items-center gap-1">
              <Link href="/rooms/new" className="flex h-11 items-center rounded-lg bg-navy px-5 font-bold text-white">
              모임 만들기
            </Link>
            <button type="button" onClick={openPast} className="h-11 px-3 text-sm font-bold text-navy">
              지난 모임 보기
            </button>
            </div>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5 pb-3">
            {(
              [
                ["all", "전체"],
                ["talking", "조율 중"],
                ["confirmed", "확정"],
                ["past", "지난 모임"],
              ] as const
            ).map(([k, l]) => (
              <Chip key={k} selected={filter === k} onClick={() => (k === "past" ? openPast() : setFilter(k))}>
                {l}
              </Chip>
            ))}
          </div>
          {filter === "past" && !past ? (
            <SkeletonRow />
          ) : list.length === 0 ? (
            <p className="py-12 text-center text-body text-sub">{filter === "past" ? "아직 지난 모임이 없어요." : filter === "confirmed" ? "아직 확정된 모임이 없어요." : filter === "talking" ? "조율 중인 모임이 없어요." : "지금 진행 중인 모임이 없어요."}</p>
          ) : (
            <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {list.map((r) => (
                <li key={r.id}>
                  <RoomListItem room={r} me={me} />
                </li>
              ))}
            </ul>
          )}
          <div className="md:hidden">
            <Fab href="/rooms/new" label="모임 만들기" />
          </div>
        </>
      )}
    </div>
  );
}
