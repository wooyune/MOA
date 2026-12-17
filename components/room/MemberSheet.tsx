"use client";

import { useEffect, useState } from "react";
import Avatar from "@/components/common/Avatar";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import { fullName } from "@/lib/friends";
import type { MemberRow } from "@/lib/room";
import { rpc, sb } from "@/lib/supabase/client";

type Rel = "none" | "sent" | "received" | "friend" | "blocked";

/** 모임방 멤버 이름을 누르면: 사진·이름#태그, 아래에 친구 신청·차단 (방장은 내보내기도) */
export default function MemberSheet({
  member,
  me,
  hostId,
  canKick,
  onKick,
  onClose,
}: {
  member: MemberRow | null;
  me: string;
  hostId: string | null;
  canKick: boolean;
  onKick: (userId: string, name: string) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [rel, setRel] = useState<Rel | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const uid = member?.user_id;
  const isMe = uid === me;

  useEffect(() => {
    if (!uid || uid === me) return;
    let alive = true;
    (async () => {
      const [f, b] = await Promise.all([
        sb().from("friendships").select("requester,status").or(`and(requester.eq.${me},addressee.eq.${uid}),and(requester.eq.${uid},addressee.eq.${me})`).maybeSingle(),
        sb().from("blocks").select("blocked").eq("blocker", me).eq("blocked", uid).maybeSingle(),
      ]);
      if (!alive) return;
      if (b.data) setRel("blocked");
      else if (!f.data) setRel("none");
      else if (f.data.status === "accepted") setRel("friend");
      else setRel(f.data.requester === me ? "sent" : "received");
    })().catch(() => alive && setRel("none"));
    return () => {
      alive = false;
      setRel(null);
    };
  }, [uid, me]);

  if (!member) return null;
  const p = member.profiles;
  const name = fullName(p);

  const act = async (fn: () => Promise<unknown>, msg: string, next: Rel) => {
    setBusy(true);
    try {
      await fn();
      setRel(next);
      toast(msg);
    } catch {
      toast("하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  const friendBtn =
    rel === "friend" ? (
      <Button variant="soft" block disabled>
        <Icon name="check" size={16} /> 친구예요
      </Button>
    ) : rel === "sent" ? (
      <Button variant="ghost" block loading={busy} onClick={() => act(() => rpc("remove_friendship", { p_user: uid }), "친구 요청을 취소했어요", "none")}>
        요청 보냄 · 취소
      </Button>
    ) : rel === "received" ? (
      <Button block loading={busy} onClick={() => act(() => rpc("send_friend_request", { p_user: uid }), `${p.nickname}님과 친구가 됐어요`, "friend")}>
        친구 요청 수락
      </Button>
    ) : rel === "none" ? (
      <Button block loading={busy} onClick={() => act(() => rpc("send_friend_request", { p_user: uid }), `${p.nickname}님에게 친구 요청을 보냈어요`, "sent")}>
        <Icon name="plus" size={16} className="text-lime" /> 친구 신청
      </Button>
    ) : null;

  return (
    <>
      <Sheet open onClose={onClose} title="멤버">
        <div className="flex flex-col items-center gap-2 pb-5 pt-1 text-center">
          <Avatar profile={p} size={80} tone={member.submitted_at ? "sky" : "fill"} />
          <p className="flex items-center gap-1 text-title2">
            {name}
            {uid === hostId && <Icon name="crown" size={18} className="text-navy" label="방장" />}
          </p>
          <p className="text-caption font-normal text-sub">
            {isMe ? "나 · " : ""}
            {uid === hostId ? "방장 · " : ""}
            {member.submitted_at ? "가능 시간을 제출했어요" : "미응답 · 아직 후보 계산에 포함되지 않아요"}
          </p>
        </div>
        {!isMe && (
          <div className="flex flex-col gap-2">
            {rel === null ? (
              <div className="h-[44px] animate-pulse rounded-lg bg-fill" />
            ) : rel === "blocked" ? (
              <Button variant="outline" block loading={busy} onClick={() => act(() => rpc("unblock_user", { p_user: uid }), "차단을 풀었어요", "none")}>
                차단 해제
              </Button>
            ) : (
              <>
                {friendBtn}
                <Button variant="ghost" block onClick={() => setAsk(true)}>
                  <span className="text-danger-text">차단</span>
                </Button>
              </>
            )}
            {canKick && (
              <Button
                variant="danger"
                block
                onClick={() => {
                  onClose();
                  onKick(member.user_id, p.nickname ?? "");
                }}
              >
                이 방에서 내보내기
              </Button>
            )}
          </div>
        )}
      </Sheet>
      <Modal
        open={ask}
        title={`${p.nickname ?? ""}님을 차단할까요?`}
        description="친구에서 빠지고, 나에게 친구 요청을 보내거나 나를 모임방에 추가할 수 없어요. 같은 방에는 그대로 있고, 상대에게는 알리지 않아요."
        actions={[
          {
            label: "차단",
            danger: true,
            onClick: () => {
              setAsk(false);
              void act(() => rpc("block_user", { p_user: uid }), `${p.nickname}님을 차단했어요`, "blocked");
            },
          },
        ]}
        onClose={() => setAsk(false)}
      />
    </>
  );
}
