"use client";

import { useEffect, useState } from "react";
import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";
import Icon from "@/components/common/Icon";
import Skeleton from "@/components/common/Skeleton";
import TopBar from "@/components/layout/TopBar";
import { Tag } from "@/components/room/RoomParts";
import { loadFeatures } from "@/lib/features";
import { NEWS_LABEL, NEWS_TONE, seenUntil, type News } from "@/lib/news";
import { failCode, reportFail } from "@/lib/report";
import { useSession } from "@/lib/session";
import { rpc } from "@/lib/supabase/client";
import { dayLabel } from "@/lib/time";
import NewsBody from "./NewsBody";

/** 새 소식: 목록에서 눌러 펼침. 열어 보면 ⋯의 새 글 표시가 사라짐 */
export default function NewsView() {
  const { user } = useSession();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
      <TopBar title="새 소식" />
      <div className="px-4 pb-8 pt-1">{user && <List key={user.id} />}</div>
    </div>
  );
}

function List() {
  const [list, setList] = useState<News[] | null>(null);
  const [failed, setFailed] = useState<"closed" | "error" | null>(null);
  const [turn, setTurn] = useState(0);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      let got: News[];
      try {
        got = await rpc<News[]>("news_list");
      } catch (e) {
        if (!live) return;
        const closed = failCode(e) === "denied" || (e as { code?: string }).code === "PGRST202"; // 꺼져 있거나 DB에 아직 없음
        if (!closed) reportFail("news", "load", e);
        return setFailed(closed ? "closed" : "error");
      }
      if (!live) return;
      setList(got);
      setFailed(null);
      // 본 데까지만 읽음으로. 이번에 본 "새 글" 표시는 화면을 떠날 때까지 둠
      if (!got.some((n) => n.is_new)) return;
      try {
        await rpc("news_seen", { p_until: seenUntil(got) });
        void loadFeatures(true);
      } catch (e) {
        reportFail("news", "save", e); // 점이 남을 뿐이라 알리지 않음. 다음에 열 때 다시 함
      }
    })();
    return () => void (live = false);
  }, [turn]);

  if (failed === "closed") return <EmptyState title="지금은 새 소식을 볼 수 없어요" />;
  if (!list)
    return failed ? (
      <EmptyState
        title="불러오지 못했어요"
        description="인터넷 연결을 확인하고 다시 시도해 주세요"
        action={
          <Button variant="soft" onClick={() => setTurn(turn + 1)}>
            다시 시도
          </Button>
        }
      />
    ) : (
      <Skeleton className="h-64 w-full rounded-card" />
    );
  if (!list.length) return <EmptyState title="아직 올라온 소식이 없어요" />;
  return (
    <ul className="rounded-card bg-surface px-4 shadow-[0_0_0_1px_var(--color-line)]">
      {list.map((n) => {
        const on = open === n.id;
        return (
          <li key={n.id} className="border-b border-line last:border-0">
            <h2>
              <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : n.id)} className="flex w-full items-center gap-2 py-3.5 text-left">
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <Tag tone={NEWS_TONE[n.kind]}>{NEWS_LABEL[n.kind]}</Tag>
                    <span className="text-caption text-sub">{dayLabel(n.published_at)}</span>
                    {n.is_new && <Tag tone="navy">새 글</Tag>}
                  </span>
                  <span className="text-base font-bold [overflow-wrap:anywhere]">{n.title}</span>
                </span>
                <Icon name="down" size={18} className={`shrink-0 text-sub ${on ? "rotate-180" : ""}`} />
              </button>
            </h2>
            {on && (
              <div className="pb-4">
                <NewsBody body={n.body} help={n.help} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
