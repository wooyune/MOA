"use client";

import Avatar from "@/components/common/Avatar";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import type { MemberRow } from "@/lib/room";
import type { RoomWithMembers } from "@/lib/rooms";
import { Stats } from "./FirstCard";
import { Note, pendingOf } from "./RoomParts";

type Props = {
  room: RoomWithMembers;
  me: string;
  total: number;
  /** 확정 전 방장만 */
  onAsk?: () => void;
  asking?: boolean;
  onInvite?: () => void;
  onMember?: (id: string) => void;
  onKick?: (id: string, name: string) => void;
  onClose: () => void;
};

/** 응답 현황: 응답 전 → 응답 완료. 회원을 누르면 멤버 창(친구 신청 · 차단 · 내보내기) */
export default function MembersSheet({ room, me, total, onAsk, asking, onInvite, onMember, onKick, onClose }: Props) {
  const list = [...room.room_members].sort((a, b) => Number(b.user_id === room.host_id) - Number(a.user_id === room.host_id) || a.joined_at.localeCompare(b.joined_at));
  const quiet = list.filter((m) => !m.submitted_at);
  const done = list.filter((m) => m.submitted_at);
  const { fresh } = pendingOf(room.room_members, me);
  const left = total - list.length;
  const askable = quiet.some((m) => !m.guest && m.user_id !== me);
  const row = (m: MemberRow) => {
    const name = m.profiles.nickname ?? "알 수 없음";
    const tag = m.user_id === room.host_id ? "방장" : m.guest ? "게스트" : "";
    const asked = !m.submitted_at && !m.guest && m.user_id !== me && !fresh.includes(m) && !!onAsk;
    const body = (
      <>
        <Avatar profile={m.profiles} size={32} tone={m.submitted_at ? "sky" : "fill"} />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-body font-bold">
            {name}
            {m.user_id === me ? "(나)" : ""}
            {tag && <span className="ml-1.5 text-caption font-semibold text-sub">{tag}</span>}
          </span>
          {!m.submitted_at && <span className="block text-[13px] font-normal text-sub">{asked ? "오늘 응답 요청을 보냈어요" : m.guest ? "응답 전 · 게스트에게는 알림을 보낼 수 없어요" : "응답 전"}</span>}
        </span>
      </>
    );
    return (
      <li key={m.user_id} className="flex min-h-14 items-center border-t border-line first:border-0">
        {onMember && !m.guest ? (
          <button type="button" onClick={() => onMember(m.user_id)} className="flex min-h-14 min-w-0 flex-1 items-center gap-2.5 py-2 text-left">
            {body}
            <Icon name="forward" size={18} className="shrink-0 text-sub" />
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2.5 py-2">{body}</div>
        )}
        {m.guest && onKick && (
          <button type="button" aria-label={`${name}님 내보내기`} onClick={() => onKick(m.user_id, name)} className="h-11 shrink-0 px-2 text-sm font-bold text-danger-text">
            내보내기
          </button>
        )}
      </li>
    );
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="응답 현황"
      footer={
        onAsk || onInvite ? (
          <div className="flex flex-col gap-2">
            {onAsk && askable && fresh.length > 0 && (
              <Button size="lg" block loading={asking} onClick={onAsk}>
                미응답자에게 응답 요청
              </Button>
            )}
            {onAsk && askable && !fresh.length && <p className="text-center text-[13px] text-sub">오늘은 요청을 보냈어요. 내일 다시 보낼 수 있어요.</p>}
            {onInvite && (
              <Button size="lg" block variant="soft" onClick={onInvite}>
                멤버 초대
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      <Stats
        rows={[
          ["bg-lime", `${done.length}명`, "응답 완료"],
          ["bg-sky-light", `${quiet.length}명`, "응답 전"],
          ["bg-fill", `${list.length}/${total}명`, "참여"],
        ]}
      />
      {quiet.length > 0 && (
        <>
          <p className="pt-3 text-[13px] font-semibold text-sub">아직 응답 전이에요. 불가능으로 세지 않아요.</p>
          <ul>{quiet.map(row)}</ul>
        </>
      )}
      {done.length > 0 && (
        <>
          <p className="pt-3 text-[13px] font-semibold text-sub">응답 완료</p>
          <ul>{done.map(row)}</ul>
        </>
      )}
      {left > 0 && <Note>빈자리가 {left}자리 있어요.</Note>}
    </Sheet>
  );
}
