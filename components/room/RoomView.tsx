"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Avatar from "@/components/common/Avatar";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import EmptyState from "@/components/common/EmptyState";
import Modal from "@/components/common/Modal";
import MoreMenu, { type MenuItem } from "@/components/common/MoreMenu";
import Sheet from "@/components/common/Sheet";
import Skeleton from "@/components/common/Skeleton";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import TopBar from "@/components/layout/TopBar";
import { errorText } from "@/lib/data";
import { computeRoom, memberName, playLabel, roomPhase, whenLabel } from "@/lib/room";
import { askPush } from "@/lib/push";
import { useSession } from "@/lib/session";
import { rpc, sb } from "@/lib/supabase/client";
import { shortDate } from "@/lib/time";
import { MODE_NAME, type Mode } from "@/lib/avail";
import { ModeField } from "./TimeFields";
import { INVITE_FLAG } from "./CreateRoom";
import InviteSheet from "./InviteSheet";
import MemberSheet from "./MemberSheet";
import RoomConfirmed from "./RoomConfirmed";
import RoomRegister from "./RoomRegister";
import RoomTalk from "./RoomTalk";
import { useRoomData } from "./useRoomData";
import type { RoomWithMembers } from "@/lib/rooms";

/** 모임방 상세. 확정 전에는 후보 화면(자세히 보기 = 시간표), 확정이면 확정 후 */
export default function RoomView({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const { user, settings, patchSettings } = useSession();
  const me = user!.id;
  const { data, state, reload } = useRoomData(id, me, settings?.apply_events ?? true);
  const [editing, setEditing] = useState(false);
  const [invite, setInvite] = useState<"created" | "menu" | null>(null);
  const [ask, setAsk] = useState<"leave" | "delete" | "transfer" | "edit" | null>(null);
  const [kick, setKick] = useState<{ id: string; name: string } | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [pushAsk, setPushAsk] = useState(false);
  const [seen, setSeen] = useState(false);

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
  const calc = useMemo(() => (data ? computeRoom(data.room, data.room.room_members, data.avail, data.busy) : null), [data]);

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
  if (state === "failed") {
    return (
      <div className="flex flex-1 flex-col">
        <TopBar backHref="/rooms" />
        <EmptyState title="모임방을 불러오지 못했어요" description="인터넷 연결을 확인하고 다시 시도해 주세요" action={<Button variant="soft" onClick={reload}>다시 시도</Button>} />
      </div>
    );
  }
  if (!data || !room || !mine || !calc) {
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
  const phase = roomPhase(room);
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

  const menu: MenuItem[] = ended
    ? []
    : isHost
      ? [
          { label: "모임방 편집", onSelect: () => setAsk("edit") },
          { label: "친구 불러오기 · 초대 링크", onSelect: () => setInvite("menu") },
          ...(others.length ? [{ label: "방장 넘기기", onSelect: () => setAsk("transfer") }] : []),
          { label: "나가기", onSelect: () => setAsk("leave") },
          { label: "모임방 삭제", danger: true, onSelect: () => setAsk("delete") },
        ]
      : [{ label: "나가기", onSelect: () => setAsk("leave") }];

  const sub = `${room.meet_mode ? `${MODE_NAME[room.meet_mode]} · ` : ""}${room.name === room.game ? "" : room.game + " · "}${playLabel(room)} · ${room.capacity ? `${room.room_members.length}/${room.capacity}명 · ` : ""}${shortDate(room.range_start).split(" ")[0]} ~ ${shortDate(room.range_end).split(" ")[0]}`;

  const top = (
    <TopBar
      backHref="/rooms"
      title={
        <span className="flex items-center gap-2">
          <span className="truncate">{room.name}</span>
          {ended && <span className="shrink-0 rounded-full bg-fill px-2 py-0.5 text-caption font-bold text-gray-text">지난 모임</span>}
        </span>
      }
      sub={sub}
      right={menu.length ? <MoreMenu items={menu} label="모임방 메뉴" /> : undefined}
    />
  );

  const common = { data, calc, me, isHost, reload, onKick: (uid: string, name: string) => setKick({ id: uid, name }), onMember: setMemberId };

  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-6xl md:px-2">{top}</div>
      <MemberStrip room={room} me={me} onMember={setMemberId} onKick={isHost && !ended ? (uid, name) => setKick({ id: uid, name }) : undefined} />
      <MemberSheet
        member={room.room_members.find((m) => m.user_id === memberId) ?? null}
        me={me}
        hostId={room.host_id}
        canKick={isHost && !ended && memberId !== me}
        onKick={(uid, name) => setKick({ id: uid, name })}
        onClose={() => setMemberId(null)}
      />
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 md:px-6">
        {!room.confirmed_date && !ended && !mine.submitted_at ? (
          <RoomRegister {...common} />
        ) : phase === "status" ? (
          <RoomTalk {...common} editing={editing} onEditing={setEditing} onInvite={isHost ? () => setInvite("menu") : undefined} />
        ) : (
          <RoomConfirmed {...common} ended={ended} />
        )}
      </div>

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
        open={pushAsk && !invite}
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
      {ask === "edit" && (
        <EditRoomSheet
          room={room}
          onClose={() => setAsk(null)}
          onSave={(name, capacity, mode) =>
            run(async () => {
              if (mode && mode !== room.meet_mode) await rpc("set_room_mode", { p_room: room.id, p_mode: mode });
              if (name !== room.name || capacity !== room.capacity) await rpc("update_room", { p_room: room.id, p_name: name, p_capacity: capacity });
            }, "모임방을 고쳤어요", () => {
              setAsk(null);
              reload();
            })
          }
        />
      )}
      {ask === "transfer" && (
        <TransferSheet
          members={others.map((m) => ({ id: m.user_id, name: memberName(m.profiles) }))}
          onClose={() => setAsk(null)}
          onPick={(u) => {
            setAsk(null);
            void run(() => rpc("transfer_host", { p_room: room.id, p_user: u.id }), `${u.name}님에게 방장을 넘겼어요`, reload);
          }}
        />
      )}
    </div>
  );
}

/** 방장 ⋯ > 모임방 편집: 이름과 총원. 총원은 지금 들어온 사람 수보다 줄일 수 없음 */
function EditRoomSheet({ room, onClose, onSave }: { room: RoomWithMembers; onClose: () => void; onSave: (name: string, capacity: number, mode: Mode | null) => Promise<void> }) {
  const joined = room.room_members.length;
  const [name, setName] = useState(room.name);
  const [cap, setCap] = useState(Math.max(room.capacity ?? joined, joined, 2));
  const [busy, setBusy] = useState(false);
  const floor = Math.max(2, joined);
  const [mode, setMode] = useState<Mode | null>(room.meet_mode ?? null);
  /** 정해 둔 방식은 다른 멤버가 응답한 뒤에는 못 바꿈. 아직 안 정한 방은 언제든 정할 수 있음 */
  const modeLocked = !!room.confirmed_date || (!!room.meet_mode && room.room_members.some((m) => m.submitted_at && !m.guest && m.user_id !== room.host_id));
  const changed = name.trim() !== room.name || cap !== room.capacity || mode !== (room.meet_mode ?? null);
  const minNote = room.min_members && room.min_members >= cap ? `최소 인원(${room.min_members}명)은 "전원"으로 바뀌어요.` : null;
  return (
    <Sheet
      open
      onClose={onClose}
      title="모임방 편집"
      footer={
        <Button
          block
          loading={busy}
          disabled={!changed}
          onClick={async () => {
            setBusy(true);
            await onSave(name.trim(), cap, mode);
            setBusy(false);
          }}
        >
          저장
        </Button>
      }
    >
      <div className="flex flex-col gap-5 pt-1">
        <TextField label="모임 이름" hint="비워 두면 작품명이나 게임명을 사용해요." placeholder={room.game} value={name} maxLength={20} showCount onChange={(e) => setName(e.target.value)} />
        <ModeField
          mode={mode}
          setMode={setMode}
          disabled={modeLocked}
          hint={
            room.confirmed_date
              ? "확정한 모임은 바꿀 수 없어요."
              : modeLocked
                ? "이미 응답한 멤버가 있어서 바꿀 수 없어요."
                : room.meet_mode
                  ? "멤버가 이 방식의 모임 가능일로 응답해요."
                  : "아직 안 정한 모임이에요. 정해도 이미 낸 응답은 그대로예요."
          }
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold">모임 총원 (나 포함)</span>
          <div className="flex items-center justify-between gap-3">
            <span className="text-caption text-sub">지금 {joined}명 들어와 있어요</span>
            <div className="flex h-11 items-center rounded-full bg-surface shadow-[inset_0_0_0_1.5px_var(--color-border)]">
              <button type="button" aria-label="한 명 줄이기" disabled={cap <= floor} onClick={() => setCap(cap - 1)} className="flex size-11 items-center justify-center text-ink disabled:text-faint">
                −
              </button>
              <span className="min-w-[56px] text-center text-body font-bold" aria-live="polite">
                {cap}명
              </span>
              <button type="button" aria-label="한 명 늘리기" disabled={cap >= 20} onClick={() => setCap(cap + 1)} className="flex size-11 items-center justify-center text-ink disabled:text-faint">
                +
              </button>
            </div>
          </div>
          <p className="text-caption font-normal text-sub">
            {cap <= joined ? "총원이 다 찼어요. 모두 가능 시간을 내면 후보가 나와요." : `${cap - joined}자리가 남아요.`}
            {minNote ? ` ${minNote}` : ""}
          </p>
        </div>
      </div>
    </Sheet>
  );
}

function TransferSheet({ members, onClose, onPick }: { members: { id: string; name: string }[]; onClose: () => void; onPick: (m: { id: string; name: string }) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const picked = members.find((m) => m.id === sel);
  return (
    <Sheet
      open
      onClose={onClose}
      title="방장 넘기기"
      footer={
        <Button block disabled={!picked} onClick={() => picked && onPick(picked)}>
          {picked ? `${picked.name}님에게 넘기기` : "멤버를 골라 주세요"}
        </Button>
      }
    >
      <p className="pb-2 text-[13px] text-sub">넘기면 나는 멤버로 남아요.</p>
      <div role="radiogroup" aria-label="새 방장">
        {members.map((m) => (
          <label key={m.id} className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-line last:border-0">
            <span className="flex size-9 items-center justify-center rounded-full bg-sky text-[13px] font-bold">{m.name.slice(0, 1)}</span>
            <span className="flex-1 text-body font-bold">{m.name}</span>
            <input type="radio" name="host" className="peer sr-only" checked={sel === m.id} onChange={() => setSel(m.id)} />
            <span aria-hidden className="size-[22px] rounded-full shadow-[inset_0_0_0_1.5px_var(--color-gray-strong)] peer-checked:shadow-[inset_0_0_0_6px_var(--color-navy)] peer-focus-visible:outline-2 peer-focus-visible:outline-navy" />
          </label>
        ))}
      </div>
    </Sheet>
  );
}

/** 모임방 위 멤버 줄: 누가 들어왔는지 이름으로. 하늘 = 가능 시간 제출, 흰 바탕 + "미응답", 방장 왕관, 남은 자리는 점선 */
/** 방장에게는 다른 사람 옆 x(내보내기). 이름을 누르면 멤버 창 */
function MemberStrip({ room, me, onMember, onKick }: { room: RoomWithMembers; me: string; onMember: (id: string) => void; onKick?: (id: string, name: string) => void }) {
  const members = [...room.room_members].sort(
    (a, b) => Number(b.user_id === room.host_id) - Number(a.user_id === room.host_id) || a.joined_at.localeCompare(b.joined_at),
  );
  const empty = Math.max(0, (room.capacity ?? 0) - members.length);
  return (
    <div className="mx-auto w-full max-w-6xl px-4 md:px-6">
      <ul aria-label={`멤버 ${members.length}명`} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
        {members.map((m) => (
          <li
            key={m.user_id}
            className={`flex shrink-0 items-center rounded-full ${m.submitted_at ? "bg-sky-light" : "bg-surface shadow-[inset_0_0_0_1px_var(--color-line)]"}`}
          >
            <button type="button" disabled={!!m.guest} onClick={() => onMember(m.user_id)} className={`flex items-center gap-1.5 py-1 pl-1 ${onKick && m.user_id !== me ? "pr-1" : "pr-3"}`}>
            <Avatar profile={m.profiles} size={24} tone={m.submitted_at ? "sky" : "fill"} />
            <span className="text-caption font-bold text-ink">
              {memberName(m.profiles)}
              {m.guest ? " · 게스트" : m.user_id === me ? " (나)" : ""}
            </span>
            {m.user_id === room.host_id && <Icon name="crown" size={13} className="text-navy" label="방장" />}
            {!m.submitted_at && <span className="text-[11px] font-semibold text-faint">미응답</span>}
            </button>
            {onKick && m.user_id !== me && (
              <button
                type="button"
                aria-label={`${memberName(m.profiles)}님 내보내기`}
                onClick={() => onKick(m.user_id, memberName(m.profiles))}
                className="flex size-8 items-center justify-center rounded-full text-sub"
              >
                <Icon name="close" size={14} />
              </button>
            )}
          </li>
        ))}
        {empty > 0 && (
          <li className="flex shrink-0 items-center rounded-full px-3 py-1 text-caption font-semibold text-sub shadow-[inset_0_0_0_1px_var(--color-border)]">
            빈 자리 {empty}
          </li>
        )}
      </ul>
    </div>
  );
}
