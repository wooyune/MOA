"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Button from "@/components/common/Button";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import { formatPhone, phoneDigits, phoneLogin, phoneSignup, rememberNext, testLogin, validPhone } from "@/lib/auth";
import { rpc } from "@/lib/supabase/client";
import { useSession } from "@/lib/session";
import InviteCard from "./InviteCard";

type Preview = { status: string; name?: string; inviter?: string; member_count?: number };
type Mode = "login" | "signup";

/** A-01 로그인: 초대 카드 + 전화번호·비밀번호 로그인/가입 (인증 문자 없음) */
export default function LoginView() {
  const params = useSearchParams();
  const next = params.get("next") ?? undefined;
  const router = useRouter();
  const session = useSession();
  const toast = useToast();
  const [invite, setInvite] = useState<Preview | null>(null);
  const code = next?.match(/^\/invite\/([\w-]+)/)?.[1];
  const [mode, setMode] = useState<Mode>("login");
  const [phone, setPhone] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState<{ phone?: string; pw?: string; pw2?: string }>({});
  const [busy, setBusy] = useState(false);

  // 이미 로그인했으면 바로 이동
  useEffect(() => {
    if (!session.loading && session.user) router.replace(next ?? "/");
  }, [session.loading, session.user, next, router]);

  useEffect(() => {
    if (!code) return;
    rpc<Preview>("invite_preview", { p_code: code }).then(setInvite, () => {});
  }, [code]);

  const switchMode = (m: Mode) => {
    setMode(m);
    setErr({});
    setPw("");
    setPw2("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const d = phoneDigits(phone);
    const ne: typeof err = {};
    if (!validPhone(d)) ne.phone = "휴대폰 번호를 확인해 주세요 (예: 010-1234-5678)";
    if (mode === "signup" && pw.length < 8) ne.pw = "비밀번호는 8자 이상으로 만들어 주세요";
    if (mode === "signup" && pw !== pw2) ne.pw2 = "비밀번호가 서로 달라요";
    setErr(ne);
    if (Object.keys(ne).length) return;
    setBusy(true);
    rememberNext(next);
    try {
      if (mode === "login") {
        await phoneLogin(d, pw);
      } else {
        const r = await phoneSignup(d, pw);
        if (r === "taken") {
          setErr({ phone: "이미 가입한 번호예요. 로그인해 주세요" });
          setBusy(false);
          return;
        }
        if (r !== "ok") throw new Error(r);
      }
      router.replace(next ?? "/");
    } catch {
      toast(mode === "login" ? "번호나 비밀번호가 맞지 않아요" : "가입하지 못했어요. 다시 시도해 주세요");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {invite?.status === "ok" && <InviteCard inviter={invite.inviter ?? ""} roomName={invite.name ?? ""} memberCount={invite.member_count ?? 0} />}
      <div role="tablist" className="flex rounded-full bg-fill p-1">
        {(["login", "signup"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => switchMode(m)}
            className={`h-10 flex-1 rounded-full text-[15px] font-semibold ${mode === m ? "bg-surface text-navy shadow-sm" : "text-sub"}`}
          >
            {m === "login" ? "로그인" : "처음이에요"}
          </button>
        ))}
      </div>
      <form className="flex flex-col gap-3 text-left" onSubmit={submit} noValidate>
        <TextField
          label="휴대폰 번호"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          placeholder="010-1234-5678"
          value={formatPhone(phone)}
          onChange={(e) => setPhone(phoneDigits(e.target.value))}
          error={err.phone}
        />
        <TextField
          label="비밀번호"
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          placeholder={mode === "signup" ? "8자 이상" : undefined}
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          error={err.pw}
        />
        {mode === "signup" && (
          <TextField
            label="비밀번호 확인"
            type="password"
            autoComplete="new-password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            error={err.pw2}
          />
        )}
        <Button type="submit" size="lg" block loading={busy} disabled={!phone || !pw || (mode === "signup" && !pw2)}>
          {mode === "login" ? "로그인" : "가입하고 시작하기"}
        </Button>
      </form>
      <p className="text-center text-caption font-normal text-sub">
        {mode === "login" ? "처음이면 [처음이에요]에서 바로 가입할 수 있어요." : "인증 문자 없이 바로 가입돼요. 번호는 로그인에만 써요."}
      </p>
      {process.env.NEXT_PUBLIC_TEST_LOGIN === "1" && <TestLogin next={next} />}
    </div>
  );
}

/** 베타 테스트용: 미리 만든 이메일 테스트 계정 */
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
      className="mt-2 flex flex-col gap-2 rounded-xl bg-surface p-4 text-left shadow-[0_0_0_1px_var(--color-line)]"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          rememberNext(next);
          await testLogin(email.trim(), pw);
          router.replace(next ?? "/");
        } catch {
          toast("로그인하지 못했어요. 다시 시도해주세요.");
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
