"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Button from "@/components/common/Button";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import { formatPhone, nicknameLogin, phoneDigits, phoneSignup, RECOVERY_QUESTION, rememberNext, resetPassword, testLogin, validPhone } from "@/lib/auth";
import { NICK_TAKEN, nicknameError } from "@/lib/nickname";
import { rpc } from "@/lib/supabase/client";
import { useSession } from "@/lib/session";
import InviteCard from "./InviteCard";

type Preview = { status: string; name?: string; inviter?: string; member_count?: number };
type Mode = "login" | "signup" | "reset";

const RESET_ERRORS: Record<string, string> = {
  no_account: "닉네임과 번호가 맞는 계정이 없어요",
  no_question: "본인확인 질문을 등록하지 않은 계정이에요. 운영자에게 문의해 주세요",
  wrong: "답이 맞지 않아요. 5번 틀리면 1시간 동안 막혀요",
  locked: "여러 번 틀려서 잠겼어요. 1시간 뒤에 다시 해 주세요",
};

/** A-01 로그인: 초대 카드 + 닉네임·비밀번호 로그인 / 번호·닉네임·비밀번호 가입 / 비밀번호 찾기 (인증 문자 없음) */
export default function LoginView() {
  const params = useSearchParams();
  const next = params.get("next") ?? undefined;
  const router = useRouter();
  const session = useSession();
  const toast = useToast();
  const [invite, setInvite] = useState<Preview | null>(null);
  const code = next?.match(/^\/invite\/([\w-]+)/)?.[1];
  const [mode, setMode] = useState<Mode>("login");
  const [nick, setNick] = useState("");
  const [phone, setPhone] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [answer, setAnswer] = useState("");
  const [err, setErr] = useState<{ nick?: string; phone?: string; pw?: string; pw2?: string; answer?: string }>({});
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
    setAnswer("");
  };
  const isNew = mode !== "login"; // 새 비밀번호를 만드는 화면 (가입·찾기)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const d = phoneDigits(phone);
    const ne: typeof err = {};
    const n = nick.trim();
    if (!n) ne.nick = "닉네임을 써 주세요";
    else if (mode === "signup" && nicknameError(n)) ne.nick = nicknameError(n) ?? undefined;
    if (isNew && !validPhone(d)) ne.phone = "휴대폰 번호를 확인해 주세요 (예: 010-1234-5678)";
    if (isNew && !answer.trim()) ne.answer = "답을 써 주세요";
    if (isNew && pw.length < 8) ne.pw = "비밀번호는 8자 이상으로 만들어 주세요";
    if (isNew && pw !== pw2) ne.pw2 = "비밀번호가 서로 달라요";
    setErr(ne);
    if (Object.keys(ne).length) return;
    setBusy(true);
    rememberNext(next);
    try {
      if (mode === "login") {
        await nicknameLogin(n, pw);
      } else if (mode === "reset") {
        const r = await resetPassword(n, d, answer, pw);
        if (RESET_ERRORS[r]) {
          setErr(r === "no_account" ? { phone: RESET_ERRORS[r] } : { answer: RESET_ERRORS[r] });
          setBusy(false);
          return;
        }
        if (r !== "ok") throw new Error(r);
        toast("비밀번호를 바꿨어요");
      } else {
        const r = await phoneSignup(d, n, pw, answer);
        if (r === "taken" || r === "nick_taken") {
          setErr(r === "taken" ? { phone: "이미 가입한 번호예요. 로그인해 주세요" } : { nick: NICK_TAKEN });
          setBusy(false);
          return;
        }
        if (r !== "ok") throw new Error(r);
      }
      router.replace(next ?? "/");
    } catch {
      toast(mode === "login" ? "닉네임이나 비밀번호가 맞지 않아요" : mode === "reset" ? "바꾸지 못했어요. 다시 시도해 주세요" : "가입하지 못했어요. 다시 시도해 주세요");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {invite?.status === "ok" && <InviteCard inviter={invite.inviter ?? ""} roomName={invite.name ?? ""} memberCount={invite.member_count ?? 0} />}
      {mode === "reset" ? (
        <div className="flex items-center justify-between">
          <p className="text-subtitle">비밀번호 찾기</p>
          <button type="button" onClick={() => switchMode("login")} className="h-10 text-caption font-semibold text-sub underline">
            로그인으로 돌아가기
          </button>
        </div>
      ) : (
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
      )}
      <form className="flex flex-col gap-3 text-left" onSubmit={submit} noValidate>
        {isNew && (
          <TextField
            label="휴대폰 번호"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="010-1234-5678"
            value={formatPhone(phone)}
            onChange={(e) => setPhone(phoneDigits(e.target.value))}
            error={err.phone}
            hint={mode === "reset" ? "가입할 때 쓴 번호" : undefined}
          />
        )}
        <TextField
          label="닉네임"
          autoComplete="username"
          maxLength={10}
          placeholder={mode === "signup" ? "2~10자, 한글·영문·숫자" : "태그(#0000) 없이 닉네임만"}
          value={nick}
          onChange={(e) => {
            setNick(e.target.value.slice(0, 10));
            setErr((x) => ({ ...x, nick: undefined }));
          }}
          error={err.nick}
          hint={mode === "signup" ? "로그인할 때 이 닉네임을 써요. 다른 사람과 겹칠 수 없어요" : undefined}
        />
        <TextField
          label={mode === "reset" ? "새 비밀번호" : "비밀번호"}
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          placeholder={isNew ? "8자 이상" : undefined}
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          error={err.pw}
        />
        {isNew && (
          <TextField
            label={mode === "reset" ? "새 비밀번호 확인" : "비밀번호 확인"}
            type="password"
            autoComplete="new-password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            error={err.pw2}
          />
        )}
        {isNew && (
          <TextField
            label={`본인확인 질문: ${RECOVERY_QUESTION}`}
            autoComplete="off"
            maxLength={40}
            placeholder={mode === "signup" ? "예: 메이플스토리" : "가입할 때 쓴 답"}
            value={answer}
            onChange={(e) => {
              setAnswer(e.target.value);
              setErr((x) => ({ ...x, answer: undefined }));
            }}
            error={err.answer}
            hint={mode === "signup" ? "비밀번호를 잊었을 때 이 답으로 찾아요. 띄어쓰기·대소문자는 안 따져요" : undefined}
          />
        )}
        <Button type="submit" size="lg" block loading={busy} disabled={!nick || !pw || (isNew && (!phone || !pw2 || !answer))}>
          {mode === "login" ? "로그인" : mode === "reset" ? "비밀번호 바꾸고 로그인" : "가입하고 시작하기"}
        </Button>
      </form>
      {mode === "login" && (
        <button type="button" onClick={() => switchMode("reset")} className="h-10 text-caption font-semibold text-sub underline">
          비밀번호를 잊었어요
        </button>
      )}
      {mode === "signup" && <p className="text-center text-caption font-normal text-sub">인증 문자 없이 바로 가입돼요. 번호는 비밀번호 찾기에만 쓰고 다른 사람에게 보이지 않아요.</p>}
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
