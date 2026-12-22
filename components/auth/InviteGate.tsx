"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Logo from "@/components/common/Logo";
import Skeleton from "@/components/common/Skeleton";
import Button from "@/components/common/Button";
import { needsOnboarding } from "@/components/layout/SessionGate";
import { rememberNext } from "@/lib/auth";
import { rpc } from "@/lib/supabase/client";
import { useSession } from "@/lib/session";
import { durationLabel, shortDate } from "@/lib/time";
import RoomUnavailable, { type UnavailableReason } from "./RoomUnavailable";
import InviteCard from "./InviteCard";
import GuestRoom from "./GuestRoom";

type Preview = {
  status: string;
  room_id?: string;
  is_member?: boolean;
  name?: string;
  game?: string;
  inviter?: string;
  member_count?: number;
  guest_open?: boolean;
  guest_return?: boolean;
  playtime?: number;
  use_time?: boolean;
  range_start?: string;
  range_end?: string;
};

export default function InviteGate({ code }: { code: string }) {
  const session = useSession();
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [blocked, block] = useState<UnavailableReason | null>(null);
  const [guest, showGuest] = useState(false);
  const [joining, wait] = useState(false);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let live = true;
    rpc<Preview>("invite_preview", { p_code: code }).then(
      (v) => {
        if (live) setPreview(v);
      },
      () => {
        if (live) fail(true);
      },
    );
    return () => {
      live = false;
    };
  }, [code, session.user?.id]);
  useEffect(() => {
    if (session.loading || !session.user || !preview) return;
    if ((preview.is_member || preview.status === "past") && preview.room_id) router.replace("/rooms/" + preview.room_id);
  }, [session.loading, session.user, preview, router]);
  const join = async () => {
    const target = needsOnboarding(session);
    if (target) {
      rememberNext("/invite/" + code);
      router.push(target);
      return;
    }
    wait(true);
    try {
      const r = await rpc<{ status: string; room_id?: string }>("join_by_code", { p_code: code });
      if (r.room_id && ["joined", "member", "past"].includes(r.status)) router.replace("/rooms/" + r.room_id);
      else block(r.status === "full" ? "full" : r.status === "deleted" ? "deleted" : r.status === "ended" ? "ended" : "blocked");
    } catch {
      fail(true);
    }
  };
  if (failed) return <Button onClick={() => location.reload()}>초대 다시 불러오기</Button>;
  if (!preview || session.loading) return <Skeleton className="h-16 w-full rounded-xl" />;
  const full = preview.status === "full";
  const reason =
    blocked ??
    (preview.status === "deleted"
      ? "deleted"
      : preview.status === "ended"
        ? "ended"
        : preview.status === "invalid"
          ? "blocked"
          : full && (!preview.guest_return || session.user)
            ? "full"
            : null);
  if (reason) return <RoomUnavailable reason={reason} loggedIn={!!session.user} />;
  if (guest && !session.user)
    return <GuestRoom code={code} canJoin={!!preview.guest_open} canReturn={!!preview.guest_return} onBack={() => showGuest(false)} />;
  const next = encodeURIComponent("/invite/" + code);
  return (
    <div className="flex flex-1 flex-col justify-center gap-4 md:flex-none md:rounded-card md:bg-surface md:p-8">
      <section className="flex flex-col items-center gap-3 text-center">
        <Logo size={64} markOnly />
        <h1 className="text-title2">모임에 초대받았어요</h1>
      </section>
      <InviteCard inviter={preview.inviter ?? ""} roomName={preview.name ?? ""} memberCount={preview.member_count ?? 0} />
      <p className="break-words text-center text-sm text-sub">
        {preview.game && preview.game !== preview.name && preview.game + " · "}
        {preview.use_time === false ? "날짜만" : preview.playtime && durationLabel(preview.playtime)}
        {preview.range_start && preview.range_end && " · " + shortDate(preview.range_start) + " ~ " + shortDate(preview.range_end)}
      </p>
      {session.user ? (
        <Button loading={joining} onClick={join}>
          이 모임에 참여하기
        </Button>
      ) : (
        <>
          {!full && (
            <Button block onClick={() => router.push("/login?next=" + next)}>
              로그인하고 참여하기
            </Button>
          )}
          {(preview.guest_open || preview.guest_return) && (
            <Button block variant="secondary" onClick={() => showGuest(true)}>
              {preview.guest_open ? "게스트로 참여하기" : "게스트로 다시 들어가기"}
            </Button>
          )}
          {full ? (
            <p className="text-center text-sm text-sub">
              정원이 찼어요. 이미 참여한 회원은{" "}
              <a className="underline" href={"/login?next=" + next}>
                로그인
              </a>
              해 주세요.
            </p>
          ) : (
            <Button variant="ghost" onClick={() => router.push("/login?mode=signup&next=" + next)}>
              처음이에요 · 가입하기
            </Button>
          )}
        </>
      )}
    </div>
  );
}
