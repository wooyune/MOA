"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Button from "@/components/common/Button";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import { LOGIN_FAILED_MESSAGE, rememberNext, testLogin } from "@/lib/auth";
import { rpc } from "@/lib/supabase/client";
import { useSession } from "@/lib/session";
import InviteCard from "./InviteCard";
import KakaoLoginButton from "./KakaoLoginButton";

type Preview = { status: string; name?: string; inviter?: string; member_count?: number };

/** A-01 로그인 버튼 영역: 초대 카드, 카카오 로그인, (베타) 테스트 계정 로그인 */
export default function LoginView() {
  const params = useSearchParams();
  const next = params.get("next") ?? undefined;
  const router = useRouter();
  const session = useSession();
  const [invite, setInvite] = useState<Preview | null>(null);
  const code = next?.match(/^\/invite\/([\w-]+)/)?.[1];

  // 이미 로그인했으면 바로 이동
  useEffect(() => {
    if (!session.loading && session.user) router.replace(next ?? "/");
  }, [session.loading, session.user, next, router]);

  useEffect(() => {
    if (!code) return;
    rpc<Preview>("invite_preview", { p_code: code }).then(setInvite, () => {});
  }, [code]);

  return (
    <div className="flex flex-col gap-3">
      {invite?.status === "ok" && <InviteCard inviter={invite.inviter ?? ""} roomName={invite.name ?? ""} memberCount={invite.member_count ?? 0} />}
      <KakaoLoginButton next={next} />
      <p className="text-center text-caption font-normal text-sub">카카오 계정으로 바로 시작해요. 처음이면 가입이 함께 진행돼요.</p>
      {process.env.NEXT_PUBLIC_TEST_LOGIN === "1" && <TestLogin next={next} />}
    </div>
  );
}

/** 베타 테스트용: 카카오 앱 설정 전에도 미리 만든 테스트 계정으로 들어갈 수 있게 */
function TestLogin({ next }: { next?: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const router = useRouter();
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="h-10 text-caption font-semibold text-sub underline">
        테스트 계정으로 로그인
      </button>
    );
  }
  return (
    <form
      className="mt-2 flex flex-col gap-2 rounded-xl bg-surface p-4 shadow-[0_0_0_1px_var(--color-line)]"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          rememberNext(next);
          await testLogin(email.trim(), pw);
          router.replace(next ?? "/");
        } catch {
          toast(LOGIN_FAILED_MESSAGE);
          setBusy(false);
        }
      }}
    >
      <p className="text-caption text-sub">베타 테스트 계정</p>
      <TextField label="이메일" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
      <TextField label="비밀번호" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      <Button type="submit" variant="outline" loading={busy} disabled={!email || !pw}>
        로그인
      </Button>
    </form>
  );
}
