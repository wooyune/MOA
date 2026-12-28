"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/common/Avatar";
import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";
import Modal from "@/components/common/Modal";
import MoreMenu from "@/components/common/MoreMenu";
import Sheet from "@/components/common/Sheet";
import { SkeletonRow } from "@/components/common/Skeleton";
import { useToast } from "@/components/common/Toast";
import { errorText } from "@/lib/data";
import { fetchBlocked, fetchFriendships, fullName, type Friendship } from "@/lib/friends";
import type { Profile } from "@/lib/room";
import { nextRoom } from "@/lib/records/roomDraft";
import { useSession } from "@/lib/session";
import { rpc, sb } from "@/lib/supabase/client";
import { useIsPC } from "@/lib/useMedia";
import Segmented from "@/components/common/Segmented";
import FriendCalendar from "./FriendCalendar";
import Groups from "./Groups";

type Found = { status: "ok" | "friend" | "sent" | "received" | "not_found" | "self"; user?: Profile };

/** F-01 친구 목록 (PC는 왼쪽 목록 + 오른쪽 고른 친구의 주간 시간표) */
export default function FriendsView() {
  const router = useRouter();
  const toast = useToast();
  const pc = useIsPC();
  const { user, profile, refreshCounts } = useSession();
  const me = user!.id;
  const [list, setList] = useState<Friendship[] | null>(null);
  const [blocked, setBlocked] = useState<Profile[]>([]);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [ask, setAsk] = useState<{ kind: "remove" | "block"; p: Profile } | null>(null);
  const [blockSheet, setBlockSheet] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  /** /friends?tab=groups 로 열면 [내 그룹]부터 */
  const [tab, setTab] = useState<"list" | "groups">("list");
  useEffect(() => {
    if (new URLSearchParams(location.search).get("tab") !== "groups") return;
    const t = setTimeout(() => setTab("groups"), 0);
    return () => clearTimeout(t);
  }, []);
  const go = (v: "list" | "groups") => {
    setTab(v);
    window.history.replaceState(null, "", v === "groups" ? "/friends?tab=groups" : "/friends");
  };

  const load = useCallback(async () => {
    try {
      const [f, b] = await Promise.all([fetchFriendships(me), fetchBlocked()]);
      setList(f);
      setBlocked(b);
      setFailed(false);
    } catch {
      setFailed(true);
    }
    void refreshCounts();
  }, [me, refreshCounts]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    const ch = sb()
      .channel(`friends-${me}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, () => void load())
      .subscribe();
    return () => {
      clearTimeout(t);
      void sb().removeChannel(ch);
    };
  }, [load, me]);

  const received = list?.filter((f) => f.status === "pending" && f.addressee === me) ?? [];
  const sent = list?.filter((f) => f.status === "pending" && f.requester === me) ?? [];
  const friends = list?.filter((f) => f.status === "accepted") ?? [];
  const pickedFriend = friends.find((f) => f.other.id === picked)?.other ?? friends[0]?.other;

  const run = async (fn: () => Promise<unknown>, done: string, action?: { label: string; onClick: () => void }) => {
    try {
      await fn();
      toast(done, action);
      await load();
    } catch (e) {
      toast(errorText(e, "처리하지 못했어요. 다시 시도해주세요."));
    }
  };

  const search = async () => {
    const m = q.trim().match(/^(.+)#(\d{4})$/);
    if (!m) {
      setFound({ status: "not_found" });
      return;
    }
    try {
      setFound(await rpc<Found>("find_user", { p_nick: m[1].trim(), p_tag: m[2] }));
    } catch {
      setFound({ status: "not_found" });
    }
  };

  const request = async (p: Profile) => {
    const r = await rpc<string>("send_friend_request", { p_user: p.id }).catch(() => null);
    if (r === "accepted") toast(`${fullName(p)}님과 친구가 됐어요`);
    else if (r) toast(`${fullName(p)}님에게 친구 요청을 보냈어요`);
    else toast("요청을 보내지 못했어요. 다시 시도해주세요.");
    setFound(null);
    setQ("");
    await load();
  };

  const copyMine = async () => {
    await navigator.clipboard.writeText(fullName(profile)).catch(() => {});
    toast("내 이름#태그를 복사했어요");
  };

  const foundMsg: Record<string, string> = {
    not_found: "찾을 수 없는 사용자예요. 이름과 태그를 다시 확인해 주세요.",
    self: "내 이름이에요",
    friend: "이미 친구예요",
    sent: "이미 요청을 보냈어요",
    received: "나에게 요청을 보낸 사람이에요. 아래에서 수락할 수 있어요.",
  };

  const listPane = (
    <div className="flex flex-col gap-4">
      <section aria-label="친구 추가" className="flex flex-col gap-2">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setFound(null);
            }}
            placeholder="이름#태그로 친구 찾기"
            aria-label="이름#태그로 친구 찾기"
            className="h-11 min-w-0 flex-1 rounded-lg bg-surface px-4 text-body outline-none shadow-[inset_0_0_0_1.5px_var(--color-border)] placeholder:text-faint focus:shadow-[inset_0_0_0_2px_var(--color-navy)]"
          />
          <Button type="submit" disabled={!q.trim()}>
            찾기
          </Button>
        </form>
        {found &&
          (found.status === "ok" && found.user ? (
            <div className="flex items-center gap-3 rounded-xl bg-surface p-3 shadow-[0_0_0_1px_var(--color-line)]">
              <Avatar profile={found.user} size={40} />
              <span className="flex-1 font-bold">
                {found.user.nickname}
                <span className="font-normal text-sub">#{found.user.tag}</span>
              </span>
              <Button size="sm" onClick={() => request(found.user!)}>
                요청
              </Button>
            </div>
          ) : (
            <p role="status" className={`px-1 text-caption ${found.status === "not_found" ? "font-semibold text-danger-text" : "text-sub"}`}>
              {foundMsg[found.status]}
            </p>
          ))}
        <p className="flex items-center gap-2 px-1 text-caption text-sub">
          내 이름 <b className="text-ink">{fullName(profile)}</b>
          <button type="button" onClick={copyMine} className="h-7 rounded-full bg-fill px-2.5 font-bold text-ink">
            복사
          </button>
        </p>
      </section>

      {received.length > 0 && (
        <section aria-label="받은 요청" className="flex flex-col gap-2">
          <h2 className="text-caption font-bold text-sub">받은 요청 {received.length}</h2>
          {received.map((f) => (
            <div key={f.id} className="flex items-center gap-3 rounded-xl bg-surface p-3 shadow-[inset_0_0_0_1.5px_var(--color-navy)]">
              <Avatar profile={f.other} size={40} />
              <span className="min-w-0 flex-1 truncate font-bold">
                {f.other.nickname}
                <span className="font-normal text-sub">#{f.other.tag}</span>
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  run(() => rpc("respond_friend", { p_id: f.id, p_accept: false }), "요청을 거절했어요", {
                    label: "차단",
                    onClick: () => void run(() => rpc("block_user", { p_user: f.other.id }), `${fullName(f.other)}님을 차단했어요`),
                  })
                }
              >
                거절
              </Button>
              <Button size="sm" onClick={() => run(() => rpc("respond_friend", { p_id: f.id, p_accept: true }), `${f.other.nickname}님과 친구가 됐어요`)}>
                수락
              </Button>
            </div>
          ))}
        </section>
      )}

      {sent.length > 0 && (
        <section aria-label="보낸 요청" className="flex flex-col gap-2">
          <h2 className="text-caption font-bold text-sub">보낸 요청 {sent.length}</h2>
          {sent.map((f) => (
            <div key={f.id} className="flex items-center gap-3 rounded-xl bg-surface p-3 shadow-[0_0_0_1px_var(--color-line)]">
              <Avatar profile={f.other} size={40} tone="fill" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">
                  {f.other.nickname}
                  <span className="font-normal text-sub">#{f.other.tag}</span>
                </span>
                <span className="block text-caption font-normal text-sub">수락을 기다리는 중</span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => run(() => rpc("remove_friendship", { p_user: f.other.id }), "요청을 취소했어요")}>
                취소
              </Button>
            </div>
          ))}
        </section>
      )}

      <section aria-label="친구 목록" className="flex flex-col gap-1">
        <div className="flex items-center justify-between pb-1">
          <h2 className="text-caption font-bold text-sub">친구 {friends.length}</h2>
          {blocked.length > 0 && (
            <button type="button" onClick={() => setBlockSheet(true)} className="h-8 text-caption font-semibold text-sub">
              차단한 사람 {blocked.length} ›
            </button>
          )}
        </div>
        {friends.length === 0 ? (
          <EmptyState title="아직 친구가 없어요" description="이름#태그로 친구를 추가해보세요. 내 이름#태그를 친구에게 알려줘도 돼요." />
        ) : (
          <ul className="flex flex-col">
            {friends.map((f) => (
              <li key={f.id} className={`flex items-center gap-1 rounded-xl ${pc && pickedFriend?.id === f.other.id ? "bg-surface shadow-[0_0_0_1px_var(--color-line)]" : ""}`}>
                <button
                  type="button"
                  onClick={() => (pc ? setPicked(f.other.id) : router.push(`/friends/${f.other.id}`))}
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-2 text-left"
                >
                  <Avatar profile={f.other} size={40} />
                  <span className="truncate font-bold">
                    {f.other.nickname}
                    <span className="font-normal text-faint">#{f.other.tag}</span>
                  </span>
                </button>
                <MoreMenu
                  label={`${f.other.nickname} 메뉴`}
                  items={[
                    { label: "시간표 보기", onSelect: () => router.push(`/friends/${f.other.id}`) },
                    { label: "함께 모임 만들기", onSelect: () => router.push(nextRoom(me,[f.other.id])) },
                    { label: "함께한 기록 보기", onSelect: () => router.push("/records?friend=" + f.other.id) },
                    { label: "친구 삭제", danger: true, onSelect: () => setAsk({ kind: "remove", p: f.other }) },
                    { label: "차단", danger: true, onSelect: () => setAsk({ kind: "block", p: f.other }) },
                  ]}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-2 md:px-6 md:pt-6">
      <h1 className="pb-4 text-title1">친구</h1>
      <Segmented
        label="친구 보기"
        className="mb-4 md:max-w-[380px]"
        value={tab}
        options={[
          { v: "list", label: received.length ? `친구 목록 ${received.length}` : "친구 목록" },
          { v: "groups", label: "내 그룹" },
        ]}
        onChange={go}
      />
      {tab === "groups" ? (
        <Groups me={me} />
      ) : failed ? (
        <EmptyState title="친구 목록을 불러오지 못했어요" description="인터넷 연결을 확인하고 다시 시도해 주세요" action={<Button variant="soft" onClick={load}>다시 시도</Button>} />
      ) : !list ? (
        <div className="flex flex-col gap-2">
          <SkeletonRow />
          <SkeletonRow />
        </div>
      ) : pc ? (
        <div className="grid grid-cols-[minmax(320px,380px)_minmax(0,1fr)] gap-6">
          {listPane}
          <section aria-label="친구 시간표">{pickedFriend ? <FriendCalendar key={pickedFriend.id} friend={pickedFriend} compact /> : <p className="py-20 text-center text-sub">친구를 고르면 시간표가 보여요</p>}</section>
        </div>
      ) : (
        listPane
      )}

      <Modal
        open={ask?.kind === "remove"}
        title={`${ask?.p.nickname ?? ""}님을 친구에서 삭제할까요?`}
        description="이미 같이 있는 모임방은 그대로예요."
        actions={[{ label: "삭제", danger: true, onClick: () => { const p = ask!.p; setAsk(null); void run(() => rpc("remove_friendship", { p_user: p.id }), "친구에서 삭제했어요"); } }]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={ask?.kind === "block"}
        title={`${ask?.p.nickname ?? ""}님을 차단할까요?`}
        description="친구에서 빠지고, 나에게 친구 요청을 보내거나 나를 모임방에 추가할 수 없어요. 상대에게는 알리지 않아요."
        actions={[{ label: "차단", danger: true, onClick: () => { const p = ask!.p; setAsk(null); void run(() => rpc("block_user", { p_user: p.id }), `${p.nickname}님을 차단했어요`); } }]}
        onClose={() => setAsk(null)}
      />
      <Sheet open={blockSheet} onClose={() => setBlockSheet(false)} title={`차단한 사람 ${blocked.length}`}>
        {blocked.length === 0 ? (
          <p className="py-6 text-center text-caption text-sub">차단한 사람이 없어요</p>
        ) : (
          <ul className="flex flex-col">
            {blocked.map((p) => (
              <li key={p.id} className="flex min-h-14 items-center gap-3">
                <Avatar profile={p} size={36} tone="fill" />
                <span className="flex-1 font-bold">{fullName(p)}</span>
                <Button size="sm" variant="ghost" onClick={() => run(() => rpc("unblock_user", { p_user: p.id }), "차단을 풀었어요")}>
                  해제
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </div>
  );
}
