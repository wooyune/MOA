"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BaseSheet from "@/components/avail/BaseSheet";
import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";
import Modal from "@/components/common/Modal";
import Skeleton from "@/components/common/Skeleton";
import { useToast } from "@/components/common/Toast";
import TopBar from "@/components/layout/TopBar";
import { hasRoutine } from "@/lib/avail";
import { errorText } from "@/lib/data";
import { memberName, whenLabel } from "@/lib/room";
import { askPush } from "@/lib/push";
import { reportFail } from "@/lib/report";
import { useSession } from "@/lib/session";
import { rpc, sb } from "@/lib/supabase/client";
import { INVITE_FLAG } from "./CreateRoom";
import { HOST_GUIDE, MEMBER_GUIDE } from "./guideSteps";
import InviteSheet from "./InviteSheet";
import MemberSheet from "./MemberSheet";
import RoomFlow from "./RoomFlow";
import { TransferSheet } from "./RoomSettings";
import { usePage } from "./usePage";
import { useRoomData } from "./useRoomData";

/** 모임방 상세(회원): 불러오기, 처음 열 때 묻는 창, 내보내기·나가기·삭제 확인. 화면은 RoomFlow */
export default function RoomView({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const { user, settings, patchSettings } = useSession();
  const me = user!.id;
  const nav = usePage();
  const { data, state, reload } = useRoomData(id, me, settings?.apply_events ?? true);
  const [invite, setInvite] = useState<"created" | "menu" | null>(null);
  const [ask, setAsk] = useState<"leave" | "delete" | "transfer" | null>(null);
  const [kick, setKick] = useState<{ id: string; name: string } | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [pushAsk, setPushAsk] = useState(false);
  const [seen, setSeen] = useState(false);
  /** 오프라인 플레이 가능 시간 안내를 이번 방문에서 닫았는지. 계정에는 [다시 보지 않기]를 골랐을 때만 저장 */
  const [offlineAsked, setOfflineAsked] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const [baseOpen, setBaseOpen] = useState(false);
  const [guided, setGuided] = useState<string | null>(null);

  // 방을 막 만들었으면 친구 불러오기 시트
  useEffect(() => {
    const t = setTimeout(() => {
      if (sessionStorage.getItem(INVITE_FLAG) !== id) return;
      sessionStorage.removeItem(INVITE_FLAG);
      setInvite("created");
    }, 0);
    return () => clearTimeout(t);
  }, [id]);

  // 처음 모임방에 들어갈 때 한 번 알림 권한
  useEffect(() => {
    if (!settings || settings.push_asked || typeof Notification === "undefined" || Notification.permission !== "default") return;
    const t = setTimeout(() => setPushAsk(true), 800);
    return () => clearTimeout(t);
  }, [settings]);

  const room = data?.room;
  const mine = room?.room_members.find((m) => m.user_id === me);

  // 처음 열면 "확인 전"을 지움
  const unseen = !!mine && !mine.seen_at;
  useEffect(() => {
    if (!unseen) return;
    void sb().from("room_members").update({ seen_at: new Date().toISOString() }).eq("room_id", id).eq("user_id", me).is("seen_at", null).then(() => reload());
  }, [unseen, id, me, reload]);

  if (state === "gone" || (state === "ok" && room && !mine)) {
    return (
      <div className="flex flex-1 flex-col">
        <TopBar backHref="/rooms" />
        <EmptyState
          title="없어진 모임이에요"
          description="방장이 모임방을 지웠거나 이 방에서 나가졌어요."
          action={
            <Link href="/rooms" className="flex h-11 items-center rounded-lg bg-navy px-5 font-bold text-white">
              모임방 목록으로
            </Link>
          }
        />
      </div>
    );
  }
  // 이미 불러온 방은 새로 고침만 실패해도 그대로 둠 (작성 중인 응답이 사라지지 않게)
  if (state === "failed" && !data) {
    return (
      <div className="flex flex-1 flex-col">
        <TopBar backHref="/rooms" />
        <EmptyState title="모임방을 불러오지 못했어요" description="인터넷 연결을 확인하고 다시 시도해 주세요" action={<Button variant="soft" onClick={reload}>다시 시도</Button>} />
      </div>
    );
  }
  if (!data || !room || !mine) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-4 md:px-6" aria-busy="true" aria-label="불러오는 중">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-72 w-full rounded-card" />
        <Skeleton className="h-14 w-full rounded-xl" />
      </div>
    );
  }

  const isHost = room.host_id === me;
  const ended = !!room.ended_at;
  // 방장 안내와 참여자 안내는 조율 중인 방에서 저마다 한 번만. 떠 있는 동안 다른 창은 기다림
  const guide = isHost ? HOST_GUIDE : MEMBER_GUIDE;
  const guiding = !ended && !room.confirmed_date && !!settings && settings.notify?.[guide] !== false && guided !== guide && !invite;
  const endGuide = () => {
    setGuided(guide);
    void patchSettings({ notify: { ...settings?.notify, [guide]: false } }).catch(() => {});
  };

  // 조율 중인 오프라인 모임인데 오프라인 플레이 가능 시간이 없으면 물음. 닫으면 이번 방문만, [다시 보지 않기]면 어느 방에서도 다시 묻지 않음
  const offlineAsk =
    room.meet_mode === "offline" && !room.confirmed_date && !room.ended_at && !!settings && !hasRoutine(settings.routine_offline) && settings.notify?.offline_routine !== false && !offlineAsked && !invite && !guiding && nav.page === "room";
  const refuseOffline = async () => {
    if (refusing) return;
    setRefusing(true);
    try {
      await patchSettings({ notify: { ...settings?.notify, offline_routine: false } });
      setOfflineAsked(true);
      toast("다시 보지 않을게요. 내 정보에서 언제든 등록할 수 있어요");
    } catch (e) {
      // 창을 그대로 두어 다시 누를 수 있게
      reportFail("room", "settings", e);
      toast(errorText(e));
    } finally {
      setRefusing(false);
    }
  };

  const others = room.room_members.filter((m) => m.user_id !== me && !m.guest);
  const guestKick = room.room_members.some(m => m.user_id === kick?.id && m.guest);

  const run = async (fn: () => Promise<unknown>, done?: string, after?: () => void) => {
    try {
      await fn();
      if (done) toast(done);
      after?.();
    } catch (e) {
      toast(errorText(e, "처리하지 못했어요. 다시 시도해주세요."));
    }
  };

  const nameOf = (uid: string) => memberName(room.room_members.find((m) => m.user_id === uid)?.profiles);

  return (
    <div className="flex flex-1 flex-col">
      <RoomFlow
        data={data}
        me={me}
        nav={nav}
        reload={reload}
        hold={offlineAsk || baseOpen}
        stale={state === "failed"}
        onInvite={() => setInvite("menu")}
        onMember={setMemberId}
        onKick={(uid, name) => setKick({ id: uid, name })}
        onTransfer={() => setAsk("transfer")}
        onLeave={() => setAsk("leave")}
        onDelete={() => setAsk("delete")}
        onGuideDone={guiding ? endGuide : undefined}
      />
      <MemberSheet
        member={room.room_members.find((m) => m.user_id === memberId) ?? null}
        me={me}
        hostId={room.host_id}
        canKick={isHost && !ended && memberId !== me}
        onKick={(uid) => setKick({ id: uid, name: nameOf(uid) })}
        onClose={() => setMemberId(null)}
      />

      {invite && (
        <InviteSheet
          roomId={room.id}
          guestAllowed={!!room.allow_guests}
          roomName={room.name}
          inviteCode={room.invite_code}
          me={me}
          memberIds={room.room_members.map((m) => m.user_id)}
          justCreated={invite === "created"}
          onClose={() => setInvite(null)}
          onAdded={reload}
        />
      )}

      {/* 확정 뒤 처음 열 때 */}
      <Modal
        open={!!room.confirmed_date && !mine.confirm_seen_at && !seen && !ended}
        title="모임이 확정됐어요"
        description={
          room.confirmed_date ? (
            <span>
              <b className="text-ink">{room.name}</b>
              <br />
              {whenLabel(room, room.confirmed_date, room.confirmed_start!)}
            </span>
          ) : null
        }
        cancelLabel="확인"
        actions={
          isHost
            ? []
            : [
                {
                  label: "변경 요청",
                  onClick: () => {
                    setSeen(true);
                    void sb().from("room_members").update({ confirm_seen_at: new Date().toISOString() }).eq("room_id", room.id).eq("user_id", me).then(reload);
                    window.dispatchEvent(new Event("moa:change-request"));
                  },
                },
              ]
        }
        onClose={() => {
          setSeen(true);
          void sb().from("room_members").update({ confirm_seen_at: new Date().toISOString() }).eq("room_id", room.id).eq("user_id", me).then(reload);
        }}
      />

      <Modal
        open={offlineAsk}
        title="오프라인 플레이 가능 시간을 등록해 주세요"
        description={
          <>
            이 모임은 오프라인이에요. 평소 플레이 가능 시간을 등록해 두면 다음 오프라인 모임에서도 바로 쓸 수 있어요.
            <span className="mt-2 block">
              {!mine.submitted_at ? "등록해도 [응답 제출]을 누르기 전에는 제출되지 않아요." : mine.linked_at ? "홈 가능일과 연결된 이 모임의 응답에도 바로 반영돼요." : "이미 낸 응답은 바뀌지 않아요."}
            </span>
            <span className="mt-2 block">[다시 보지 않기]를 누르면 다른 오프라인 모임방에서도 이 안내가 나오지 않아요.</span>
          </>
        }
        cancelLabel="나중에"
        actions={[
          {
            label: "등록하기",
            onClick: () => {
              setOfflineAsked(true);
              setBaseOpen(true);
            },
          },
          { label: "다시 보지 않기", soft: true, busy: refusing, onClick: () => void refuseOffline() },
        ]}
        onClose={() => setOfflineAsked(true)}
      />
      {baseOpen && <BaseSheet mode="offline" onClose={() => setBaseOpen(false)} onSaved={() => void reload()} />}

      <Modal
        open={pushAsk && !invite && !guiding && !offlineAsk && !baseOpen}
        title="모임 소식을 알림으로 받을까요?"
        description="확정, 변경 요청, 시작 전 알림 같은 소식을 알려드려요."
        cancelLabel="나중에"
        actions={[
          {
            label: "알림 받기",
            onClick: async () => {
              setPushAsk(false);
              await patchSettings({ push_asked: true }).catch(() => {});
              await askPush().catch(() => {});
            },
          },
        ]}
        onClose={() => {
          setPushAsk(false);
          void patchSettings({ push_asked: true }).catch(() => {});
        }}
      />

      <Modal
        open={ask === "leave"}
        title="모임방을 나갈까요?"
        description={isHost && others.length ? "방장은 다음에 들어온 멤버에게 넘어가요." : others.length ? undefined : "마지막 멤버라 나가면 방이 없어져요."}
        actions={[{ label: "나가기", danger: true, onClick: () => run(() => rpc("leave_room", { p_room: room.id }), "모임방을 나갔어요", () => router.replace("/rooms")) }]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={ask === "delete"}
        title="모임방을 삭제할까요?"
        description="멤버 모두에게서 방이 없어지고 되돌릴 수 없어요."
        actions={[{ label: "삭제", danger: true, onClick: () => run(() => rpc("delete_room", { p_room: room.id }), "모임방을 삭제했어요", () => router.replace("/rooms")) }]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={!!kick}
        title={`${kick?.name ?? ""}님을 내보낼까요?`}
        description={guestKick ? "게스트 응답과 재접속 코드를 지우고 새 게스트 참여를 닫아요." : "이 계정은 초대 링크로 다시 참여할 수 없어요."}
        actions={[
          {
            label: "내보내기",
            danger: true,
            onClick: () => {
              const k = kick!;
              setKick(null);
              void run(() => guestKick ? rpc("manage_guests",{p_room:room.id,p_allow:false,p_remove:k.id}) : rpc("kick_member", { p_room: room.id, p_user: k.id }), `${k.name}님을 내보냈어요`, reload);
            },
          },
        ]}
        onClose={() => setKick(null)}
      />
      {ask === "transfer" && (
        <TransferSheet
          room={room}
          me={me}
          onClose={() => setAsk(null)}
          onPick={(uid, name) => {
            setAsk(null);
            void run(() => rpc("transfer_host", { p_room: room.id, p_user: uid }), `${name}님에게 방장을 넘겼어요`, reload);
          }}
        />
      )}
    </div>
  );
}
