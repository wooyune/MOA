import Icon from "@/components/common/Icon";

type Props = { inviter: string; roomName: string; memberCount: number };

/** A-01 ② 초대 링크로 들어왔을 때 버튼 위에 보여주는 카드 */
export default function InviteCard({ inviter, roomName, memberCount }: Props) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3.5">
      <span className="flex size-10 flex-none items-center justify-center rounded-md bg-lime text-navy">
        <Icon name="room" size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-caption text-sub">{inviter ? inviter + "님이 초대했어요" : "초대받은 모임"}</p>
        <p className="mt-0.5 truncate text-base font-bold">{roomName}</p>
        <p className="mt-0.5 text-caption font-normal text-sub">참여 인원 {memberCount}명</p>
      </div>
    </div>
  );
}
