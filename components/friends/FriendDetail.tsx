"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/common/Avatar";
import EmptyState from "@/components/common/EmptyState";
import Modal from "@/components/common/Modal";
import MoreMenu from "@/components/common/MoreMenu";
import Skeleton from "@/components/common/Skeleton";
import { useToast } from "@/components/common/Toast";
import TopBar from "@/components/layout/TopBar";
import { nextRoom } from "@/lib/records/roomDraft";
import { useSession } from "@/lib/session";
import { fullName } from "@/lib/friends";
import type { Profile } from "@/lib/room";
import { rpc, sb } from "@/lib/supabase/client";
import FriendCalendar from "./FriendCalendar";

/** F-01 친구 시간표 (/friends/[id]) */
export default function FriendDetail({ id }: { id: string }) {
  const router = useRouter();
  const { settings, user } = useSession();
  const toast = useToast();
  const [p, setP] = useState<Profile | null | undefined>(undefined);
  const [ask, setAsk] = useState<"remove" | "block" | null>(null);

  useEffect(() => {
    sb()
      .from("profiles")
      .select("id, nickname, tag, avatar_url, kakao_nickname")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => setP((data as Profile) ?? null));
  }, [id]);

  const run = async (fn: string, done: string) => {
    try {
      await rpc(fn, { p_user: id });
      toast(done);
      router.replace("/friends");
    } catch {
      toast("처리하지 못했어요. 다시 시도해주세요.");
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-6xl md:px-2">
        <TopBar
          backHref="/friends"
          title={
            p ? (
              <span className="flex items-center gap-2">
                <Avatar profile={p} size={28} />
                {p.nickname}
                <span className="font-normal text-sub">#{p.tag}</span>
              </span>
            ) : undefined
          }
          right={
            p ? (
              <MoreMenu
                label="친구 메뉴"
                items={[
                  {label:"함께 모임 만들기",onSelect:()=>router.push(nextRoom(user!.id,[id]))},
                  ...(settings?.records_enabled ? [{label:"함께한 기록", onSelect:()=>router.push("/records?friend="+id)}] : []),
                  { label: "친구 삭제", danger: true, onSelect: () => setAsk("remove") },
                  { label: "차단", danger: true, onSelect: () => setAsk("block") },
                ]}
              />
            ) : undefined
          }
        />
      </div>
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 pb-6 md:px-6">
        {p === undefined ? <Skeleton className="h-[420px] w-full rounded-card" /> : p === null ? <EmptyState title="찾을 수 없는 사용자예요" /> : <FriendCalendar friend={p} />}
      </div>
      <Modal
        open={ask === "remove"}
        title={`${p?.nickname ?? ""}님을 친구에서 삭제할까요?`}
        description="이미 같이 있는 모임방은 그대로예요."
        actions={[{ label: "삭제", danger: true, onClick: () => run("remove_friendship", "친구에서 삭제했어요") }]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={ask === "block"}
        title={`${p?.nickname ?? ""}님을 차단할까요?`}
        description="친구에서 빠지고 상대에게는 알리지 않아요."
        actions={[{ label: "차단", danger: true, onClick: () => run("block_user", `${p ? fullName(p) : ""}님을 차단했어요`) }]}
        onClose={() => setAsk(null)}
      />
    </div>
  );
}
