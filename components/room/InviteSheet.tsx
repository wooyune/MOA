"use client";

import { useEffect, useMemo, useState } from "react";
import Avatar from "@/components/common/Avatar";
import Button from "@/components/common/Button";
import Checkbox from "@/components/common/Checkbox";
import Skeleton from "@/components/common/Skeleton";
import { useToast } from "@/components/common/Toast";
import { errorText } from "@/lib/data";
import { draft } from "@/lib/records/roomDraft";
import { fetchFriendships, type Friendship } from "@/lib/friends";
import { inviteUrl } from "@/lib/room";
import { rpc } from "@/lib/supabase/client";
import Sheet from "@/components/common/Sheet";

type Props = {
  guestAllowed: boolean;
  roomId: string;
  roomName: string;
  inviteCode: string;
  me: string;
  memberIds: string[];
  /** 방을 막 만들었을 때 안내 문구 */
  justCreated?: boolean;
  onClose: () => void;
  onAdded: () => void;
};

/** R-02 친구 불러오기 시트 (모바일 바텀시트, PC 가운데 팝업 440) */
export default function InviteSheet({ guestAllowed, roomId, roomName, inviteCode, me, memberIds, justCreated, onClose, onAdded }: Props) {
  const toast = useToast();
  const [friends, setFriends] = useState<Friendship[] | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  /** 친구는 아니지만 지난 모임에 같이 있던 회원. 바로 넣지 않고 초대 알림만 보냄 */
  const [past, setPast] = useState<{ id: string; name: string }[]>([]);
  const [pastPicked, setPastPicked] = useState<string[]>([]);
  const [changing, change] = useState(false);
  const [allowed, allow] = useState(guestAllowed);
  const toggleGuests = async () => {
    change(true);
    try {
      await rpc("manage_guests", {p_room:roomId,p_allow:!allowed});
      allow(!allowed);
      onAdded();
    } catch { toast("게스트 설정을 바꾸지 못했어요."); }
    finally { change(false); }
  };
  const url = typeof window === "undefined" ? "" : inviteUrl(inviteCode);

  useEffect(() => {
    fetchFriendships(me).then(
      (list) => {
        const friends = list.filter((f) => f.status === "accepted");
        setFriends(friends);
        const item = justCreated && draft(me, roomId, true);
        if (!item) return;
        setPicked(friends.map(f => f.other.id).filter(id => item.ids.includes(id) && id !== me));
        const rest = item.ids.filter((id) => id !== me && item.names?.[id] && !friends.some((f) => f.other.id === id)).map((id) => ({ id, name: item.names![id] }));
        setPast(rest);
        setPastPicked(rest.map((p) => p.id));
      },
      () => setFriends([]),
    );
  }, [me, justCreated, roomId]);

  const shown = useMemo(() => (friends ?? []).filter((f) => !memberIds.includes(f.other.id) && (f.other.nickname ?? "").includes(q.trim())), [friends, memberIds, q]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast("링크를 복사했어요");
    } catch {
      toast("복사하지 못했어요. 링크를 길게 눌러 복사해 주세요.");
    }
  };

  const add = async () => {
    setBusy(true);
    try {
      const n = picked.length ? await rpc<number>("invite_friends", { p_room: roomId, p_users: picked }) : 0;
      // 친구는 이미 들어왔으니, 초대 알림만 실패하면 그 사실을 따로 알림
      const sent = pastPicked.length ? await rpc<number>("invite_past_members", { p_room: roomId, p_users: pastPicked }).catch(() => -1) : 0;
      const parts = [n ? `${n}명을 불렀어요${n < picked.length ? " (총원이 차서 일부는 못 불렀어요)" : ""}` : "", sent > 0 ? `${sent}명에게 초대 알림을 보냈어요` : sent < 0 ? "초대 알림은 보내지 못했어요. 링크로 불러 주세요" : ""].filter(Boolean);
      toast(parts.join(". ") || "부를 수 없었어요. 총원이 찼거나 부를 수 없는 사람이에요");
      onAdded();
      onClose();
    } catch (e) {
      toast(errorText(e, "친구를 부르지 못했어요. 다시 시도해주세요."));
      setBusy(false);
    }
  };

  const noFriends = friends !== null && friends.length === 0;

  return (
    <Sheet
      open
      onClose={onClose}
      title="친구 불러오기"
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            나중에
          </Button>
          <Button block disabled={!picked.length && !pastPicked.length} loading={busy} onClick={add}>
            {picked.length + pastPicked.length ? `${picked.length + pastPicked.length}명 ${pastPicked.length ? "부르기" : "추가하기"}` : "추가하기"}
          </Button>
        </div>
      }
    >
      <p className="pb-3 text-[13px] leading-normal text-sub">
        {justCreated ? `"${roomName}" 방을 만들었어요. ` : ""}고른 친구는 바로 방에 들어가고 알림을 받아요.
      </p>
      {!noFriends && (
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="닉네임으로 찾기"
          aria-label="닉네임으로 찾기"
          className="mb-2 h-11 w-full rounded-lg bg-fill px-4 text-body outline-none placeholder:text-faint focus:shadow-[inset_0_0_0_2px_var(--color-navy)]"
        />
      )}
      {friends === null ? (
        <div className="flex flex-col gap-2 py-2">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : noFriends ? (
        <div className="py-6 text-center">
          <p className="text-body font-bold">아직 친구가 없어요</p>
          <p className="pt-1 text-caption font-normal text-sub">아래 초대 링크로 불러보세요. 들어온 사람은 친구 신청도 할 수 있어요.</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="py-6 text-center text-caption text-sub">{q ? "찾는 친구가 없어요" : "부를 수 있는 친구가 모두 방에 있어요"}</p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((f) => (
            <li key={f.id} className="flex items-center gap-3">
              <Avatar profile={f.other} size={36} />
              <Checkbox
                className="flex-1 flex-row-reverse justify-between"
                checked={picked.includes(f.other.id)}
                onChange={(e) => setPicked((p) => (e.target.checked ? [...p, f.other.id] : p.filter((x) => x !== f.other.id)))}
              >
                <span className="font-bold">{f.other.nickname}</span>
                <span className="text-sub">#{f.other.tag}</span>
              </Checkbox>
            </li>
          ))}
        </ul>
      )}
      {past.length > 0 && (
        <section aria-label="지난 모임에 같이 있던 사람" className="border-t border-line pt-3">
          <p className="text-[13px] font-semibold">지난 모임에 같이 있던 사람</p>
          <p className="text-caption text-sub">친구가 아니라서 초대 알림만 가요. 본인이 들어와야 참여돼요.</p>
          <ul>
            {past.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <Avatar profile={{ nickname: p.name }} size={36} tone="fill" />
                <Checkbox className="flex-1 flex-row-reverse justify-between" checked={pastPicked.includes(p.id)} onChange={(e) => setPastPicked((l) => (e.target.checked ? [...l, p.id] : l.filter((x) => x !== p.id)))}>
                  <span className="font-bold">{p.name}</span>
                </Checkbox>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="mt-4 rounded-xl bg-fill px-3 py-2">
        <Checkbox disabled={changing} checked={allowed} onChange={toggleGuests}>링크로 게스트 참여 허용</Checkbox>
        <p className="mt-1 text-caption text-sub">{allowed ? "링크가 있으면 가입 없이 참여하고 멤버 이름과 가능 시간을 볼 수 있어요. 꺼도 기존 게스트는 유지돼요." : "새 게스트는 참여할 수 없어요. 기존 게스트는 재접속할 수 있어요."}</p>
      </div>
      <p className="pb-1.5 pt-4 text-[13px] font-semibold">친구가 아닌 사람은 링크로</p>
      <div className="flex gap-2">
        <input readOnly value={url} aria-label="초대 링크" onFocus={(e) => e.target.select()} className="h-11 min-w-0 flex-1 rounded-lg bg-surface px-3 text-sm text-sub shadow-[inset_0_0_0_1.5px_var(--color-border)]" />
        <Button variant="soft" onClick={copy}>
          복사
        </Button>
      </div>
    </Sheet>
  );
}
