"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Logo from "@/components/common/Logo";
import Skeleton from "@/components/common/Skeleton";
import Button from "@/components/common/Button";
import SessionFailed from "@/components/layout/SessionFailed";
import { needsOnboarding } from "@/components/layout/SessionGate";
import { rememberNext } from "@/lib/auth";
import { rpc } from "@/lib/supabase/client";
import { useSession } from "@/lib/session";
import { sessionStatus } from "@/lib/sessionStore";
import { MODE_NAME, type Mode } from "@/lib/avail";
import { dateLabel, durationLabel } from "@/lib/time";
import { Note, Pairs } from "@/components/room/RoomParts";
import RoomUnavailable, { type UnavailableReason } from "./RoomUnavailable";
import GuestRoom from "./GuestRoom";

type Preview = {
  status: string;
  room_id?: string;
  is_member?: boolean;
  name?: string;
  game?: string;
  inviter?: string;
  meet_mode?: Mode | null;

  member_count?: number;
  guest_open?: boolean;
  guest_return?: boolean;
  playtime?: number;
  range_start?: string;
  range_end?: string;
};

/**
 * 초대 링크. 회원인지 비회원인지 확실할 때만 화면을 고름: 확인하지 못했으면 로그인·게스트 버튼 대신 재시도 화면.
 * 계정이 바뀌면 앞사람 기준으로 받은 초대 정보(참여 여부)와 게스트 화면을 버리고 새로 시작
 */
export default function InviteGate({ code, privacy }: { code: string; privacy: string }) {
  const session = useSession();
  const status = sessionStatus(session);
  if (status === "failed") return <SessionFailed />;
  if (status === "loading") return <Skeleton className="h-16 w-full rounded-xl" />;
  return <Invite key={session.user?.id ?? "guest"} code={code} privacy={privacy} />;
}

function Invite({ code, privacy }: { code: string; privacy: string }) {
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
  }, [code]);
  useEffect(() => {
    if (!session.user || !preview) return;
    if ((preview.is_member || preview.status === "past") && preview.room_id) router.replace("/rooms/" + preview.room_id);
  }, [session.user, preview, router]);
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
  if (!preview) return <Skeleton className="h-16 w-full rounded-xl" />;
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
    return <GuestRoom code={code} privacy={privacy} canJoin={!!preview.guest_open} canReturn={!!preview.guest_return} onBack={() => showGuest(false)} />;
  const next = encodeURIComponent("/invite/" + code);
  const rows = (
    [
      ["작품", preview.game],
      ["방식", preview.meet_mode && MODE_NAME[preview.meet_mode]],
      ["기간", preview.range_start && preview.range_end && `${dateLabel(preview.range_start)}~${dateLabel(preview.range_end)}`],
      ["플레이타임", preview.playtime && durationLabel(preview.playtime)],
      ["참여", `${preview.member_count ?? 0}명`],
    ] as [string, string | undefined][]
  ).filter((r): r is [string, string] => !!r[1]);
  return (
    <div className="flex flex-1 flex-col justify-center md:flex-none">
      <section className="flex flex-col gap-3.5 rounded-card bg-surface px-[18px] py-6 shadow-[0_0_0_1px_var(--color-line)]">
        <Logo size={44} markOnly />
        <div>
          <p className="break-words text-[13px] text-sub">{preview.inviter ? `방장 ${preview.inviter}님이 초대했어요` : "모임에 초대받았어요"}</p>
          <h1 className="mt-1 break-words text-title1">{preview.name}</h1>
        </div>
        <Pairs rows={rows} />
        <Note>되는 날만 알려 주면 모두 되는 일정을 찾아 드려요. 서로의 개인 일정은 보이지 않아요.</Note>
        {session.user ? (
          <Button size="lg" block loading={joining} onClick={join}>
            참여하기
          </Button>
        ) : (
          <>
            {!full && (
              <Button size="lg" block onClick={() => router.push("/login?next=" + next)}>
                로그인하고 참여하기
              </Button>
            )}
            {(preview.guest_open || preview.guest_return) && (
              <>
                <Button size="lg" block variant="soft" onClick={() => showGuest(true)}>
                  {preview.guest_open ? "게스트로 참여하기" : "게스트로 다시 들어가기"}
                </Button>
                <p className="text-center text-caption font-normal text-sub">게스트는 알림을 받을 수 없어요. 확정되면 이 링크에서 확인해요.</p>
              </>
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
              <button type="button" className="h-11 text-sm font-bold text-navy" onClick={() => router.push("/login?mode=signup&next=" + next)}>
                처음이에요 · 가입하기
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
