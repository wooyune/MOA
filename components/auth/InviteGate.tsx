"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Logo from "@/components/common/Logo";
import Skeleton from "@/components/common/Skeleton";
import { needsOnboarding } from "@/components/layout/SessionGate";
import { rememberNext } from "@/lib/auth";
import { rpc } from "@/lib/supabase/client";
import { useSession } from "@/lib/session";
import InviteCard from "./InviteCard";
import Button from "@/components/common/Button";
import RoomUnavailable, { type UnavailableReason } from "./RoomUnavailable";

type Preview = { status: "ok" | "deleted" | "ended" | "past" | "invalid" | "full"; room_id?: string; name?: string; inviter?: string; member_count?: number };

/**
 * 초대 링크 (/invite/코드).
 * 없어진 방·끝난 방은 로그인 전에 알려주고, 로그인했으면 바로 참여해서 모임방으로 갑니다.
 * 처음이면 가입(A-02~A-04)을 마친 뒤 이 주소로 돌아와 참여합니다.
 */
export default function InviteGate({ code }: { code: string }) {
  const session = useSession();
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [blocked, setBlocked] = useState<UnavailableReason | null>(null);
  const joining = useRef(false);

  useEffect(() => {
    rpc<Preview>("invite_preview", { p_code: code }).then(setPreview, () => setPreview({ status: "invalid" }));
  }, [code]);

  useEffect(() => {
    if (session.loading || !session.user || !preview) return;
    if (preview.status === "deleted" || preview.status === "ended" || preview.status === "invalid" || preview.status === "full") return;
    const target = needsOnboarding(session);
    if (target) {
      rememberNext(`/invite/${code}`);
      router.replace(target);
      return;
    }
    if (joining.current) return;
    joining.current = true;
    rpc<{ status: string; room_id?: string }>("join_by_code", { p_code: code }).then(
      (r) => {
        if (r.room_id && (r.status === "joined" || r.status === "member" || r.status === "past")) router.replace(`/rooms/${r.room_id}`);
        else setBlocked(r.status === "deleted" ? "deleted" : r.status === "ended" ? "ended" : r.status === "full" ? "full" : "blocked");
      },
      () => setBlocked("blocked"),
    );
  }, [session, preview, code, router]);

  const reason: UnavailableReason | null =
    blocked ?? (preview?.status === "deleted" ? "deleted" : preview?.status === "ended" ? "ended" : preview?.status === "full" ? "full" : preview?.status === "invalid" ? "blocked" : null);
  if (reason) return <RoomUnavailable reason={reason} loggedIn={!!session.user} />;

  if (!preview || session.loading || session.user) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3" aria-busy="true">
        <Skeleton className="h-16 w-full rounded-xl" />
        <p className="text-caption text-sub">모임방에 들어가는 중</p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col md:flex-none md:rounded-card md:border md:border-line md:bg-surface md:px-9 md:pb-8 md:pt-12">
      <section className="flex flex-1 flex-col items-center justify-center gap-4 text-center md:flex-none">
        <Logo size={72} markOnly />
        <p className="text-subtitle">
          친구들과 게임할 시간,
          <br />한 번에 맞춰요
        </p>
      </section>
      <div className="mt-8 flex flex-col gap-3">
        <InviteCard inviter={preview.inviter ?? ""} roomName={preview.name ?? ""} memberCount={preview.member_count ?? 0} />
        <Button size="lg" block onClick={() => router.push(`/login?next=${encodeURIComponent(`/invite/${code}`)}`)}>
          로그인하고 참여하기
        </Button>
        <Button size="lg" variant="secondary" block onClick={() => router.push(`/login?mode=signup&next=${encodeURIComponent(`/invite/${code}`)}`)}>
          처음이에요 · 가입하고 참여하기
        </Button>
        <p className="text-center text-caption font-normal text-sub">로그인하면 바로 참여돼요. 처음이면 가입을 마친 뒤 참여돼요.</p>
      </div>
    </div>
  );
}
