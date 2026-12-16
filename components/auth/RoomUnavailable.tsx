import Link from "next/link";
import Icon from "@/components/common/Icon";
import type { IconName } from "@/lib/icons";

export type UnavailableReason = "blocked" | "deleted" | "ended" | "full";

const COPY: Record<UnavailableReason, { icon: IconName; title: string; body: string }> = {
  // 강퇴·망가진 링크: 이유를 드러내지 않습니다
  blocked: { icon: "lock", title: "이 모임방에 들어갈 수 없어요", body: "링크가 맞는지 초대한 친구에게\n확인해 보세요." },
  deleted: { icon: "roomGone", title: "없어진 모임방이에요", body: "방장이 모임방을 지웠어요." },
  ended: { icon: "roomDone", title: "이미 끝난 모임이에요", body: "모임 날짜가 지나서\n더 이상 참여할 수 없어요." },
  full: { icon: "lock", title: "모임방이 다 찼어요", body: "정해 둔 총원이 모두 들어왔어요.\n방장에게 물어보세요." },
};

/**
 * A-01 ⑤ 들어갈 수 없는 초대 링크.
 * 없어진 방·끝난 방은 로그인 전에, 강퇴 여부는 로그인 뒤에 확인합니다.
 * 이미 멤버였던 끝난 모임은 이 화면 대신 "지난 모임"으로 보냅니다.
 */
export default function RoomUnavailable({ reason, loggedIn }: { reason: UnavailableReason; loggedIn: boolean }) {
  const c = COPY[reason];
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-3.5 text-center">
        <span className="flex size-[72px] items-center justify-center rounded-full bg-fill text-gray-strong">
          <Icon name={c.icon} size={36} />
        </span>
        <h1 className="mt-1 text-title2">{c.title}</h1>
        <p className="whitespace-pre-line text-body text-sub">{c.body}</p>
      </div>
      <Link
        href={loggedIn ? "/" : "/login"}
        className="flex h-[52px] w-full items-center justify-center rounded-xl bg-navy text-base font-bold text-white"
      >
        {loggedIn ? "홈으로" : "MOA 시작하기"}
      </Link>
    </div>
  );
}
