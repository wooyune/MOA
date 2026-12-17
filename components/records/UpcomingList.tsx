"use client";

import { useEffect, useState } from "react";
import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";
import { SkeletonRow } from "@/components/common/Skeleton";
import { FlowerDot } from "@/components/calendar/CategorySheet";
import { useSession } from "@/lib/session";
import { fetchUpcoming, type UpcomingItem } from "@/lib/records/upcoming";
import type { RecordsBundle } from "@/lib/records/types";
import { dateLabel, endLabel, hhmm } from "@/lib/time";
import { useRouter } from "next/navigation";

/** 예정(앞으로 90일) · 진행 중. 저장하지 않고 원본 일정에서 바로 계산 (날짜순 목록) */
export default function UpcomingList({ bundle, ongoing, collection }: { bundle: RecordsBundle; ongoing: boolean; collection: string }) {
  const userId = useSession().user?.id;
  const router = useRouter();
  const [items, setItems] = useState<UpcomingItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    fetchUpcoming(bundle, userId).then(
      (r) => {
        if (!live) return;
        setFailed(false);
        setItems(r);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [bundle, userId]);
  if (failed) return <EmptyState title="일정을 불러오지 못했어요" description="연결을 확인하고 다시 시도해 주세요" />;
  if (!items)
    return (
      <div className="flex flex-col gap-2">
        <SkeletonRow />
        <SkeletonRow />
      </div>
    );
  const list = items.filter((i) => i.ongoing === ongoing && (collection === "all" || i.collectionId === collection));
  const cols = new Map(bundle.collections.map((c) => [c.id, c]));
  if (!list.length)
    return ongoing ? (
      <EmptyState title="지금 진행 중인 일정이 없어요" />
    ) : (
      <EmptyState title="다가오는 일정이 없어요" action={<Button onClick={() => router.push("/")}>일정 추가</Button>} />
    );
  return (
    <ul className="overflow-hidden rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
      {list.map((i) => (
        <li key={i.key} className="border-b border-line last:border-0">
          <button
            type="button"
            onClick={() => router.push(i.roomId ? `/rooms/${i.roomId}` : `/?date=${i.date}`)}
            className="flex min-h-[56px] w-full items-center gap-3 px-3.5 py-2 text-left"
          >
            <FlowerDot color={cols.get(i.collectionId)?.color ?? null} size={18} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body font-semibold">{i.title}</span>
              <span className="block truncate text-caption text-sub">
                {dateLabel(i.date)} · {i.start_min == null ? "시간 없음" : `${hhmm(i.start_min)} ~ ${endLabel(i.end_min!, { short: true })}`}
                {i.roomId ? " · 확정 모임" : ""}
              </span>
            </span>
            {i.ongoing && <span className="rounded-full bg-lime px-2 py-0.5 text-caption font-extrabold">진행 중</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
