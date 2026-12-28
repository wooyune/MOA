"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/common/Button";
import Logo from "@/components/common/Logo";
import Skeleton from "@/components/common/Skeleton";
import TextField from "@/components/common/TextField";
import { failCode, reportFail } from "@/lib/report";
import { sb } from "@/lib/supabase/client";
import LoadFailed from "./LoadFailed";
import SameUser from "./SameUser";

type Step = { at: "loading" | "failed" | "start" } | { at: "code"; factorId: string; qr?: string; secret?: string };

const errorCode = (e: unknown) => (e as { code?: unknown } | null)?.code;

/** 운영자 2단계 인증(인증 앱). 처음이면 QR로 등록, 다음부터는 6자리만. QR과 키는 화면에만 있고 저장하지 않음 */
export default function MfaGate({ uid }: { uid: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ at: "loading" });
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    const { data, error: e } = await sb().auth.mfa.listFactors();
    // 못 읽은 것을 "등록한 기기 없음"으로 보고 새로 등록시키지 않음
    if (e) return setStep({ at: "failed" });
    setStep(data.totp[0] ? { at: "code", factorId: data.totp[0].id } : { at: "start" });
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void check(), 0);
    return () => clearTimeout(t);
  }, [check]);

  const enroll = async () => {
    setBusy(true);
    setError("");
    try {
      const { mfa } = sb().auth;
      const { data: list, error: e1 } = await mfa.listFactors();
      if (e1) throw e1;
      if (list.totp[0]) return setStep({ at: "code", factorId: list.totp[0].id }); // 그 사이 다른 탭에서 등록함
      // 등록하다 만 것은 지워야 새로 만들 수 있음
      for (const f of list.all.filter((x) => x.factor_type === "totp" && x.status !== "verified")) {
        const { error: e2 } = await mfa.unenroll({ factorId: f.id });
        if (e2) throw e2;
      }
      const { data, error: e3 } = await mfa.enroll({ factorType: "totp", issuer: "MOA" });
      if (e3) throw e3;
      setStep({ at: "code", factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch (e) {
      reportFail("admin", "save", e);
      setError(errorCode(e) === "mfa_totp_enroll_not_enabled" ? "Supabase 설정에서 인증 앱(TOTP)이 꺼져 있어요" : "등록을 시작하지 못했어요. 다시 시도해 주세요");
    } finally {
      setBusy(false);
    }
  };

  const digits = code.replace(/\D/g, "");
  const verify = async (ev: FormEvent) => {
    ev.preventDefault();
    if (step.at !== "code" || digits.length !== 6 || busy) return;
    setBusy(true);
    setError("");
    const { error: e } = await sb().auth.mfa.challengeAndVerify({ factorId: step.factorId, code: digits });
    if (!e) return router.refresh(); // 서버가 새 토큰으로 다시 확인하고 화면을 바꿈
    setBusy(false);
    if (errorCode(e) === "mfa_verification_failed") return setError("번호가 맞지 않아요. 앱에 지금 보이는 번호를 넣어 주세요");
    reportFail("admin", "save", e);
    setError(e.status === 429 ? "여러 번 틀렸어요. 잠시 뒤에 다시 해 주세요" : failCode(e) === "network" ? "인터넷 연결을 확인하고 다시 시도해 주세요" : "확인하지 못했어요. 다시 시도해 주세요");
  };

  return (
    <SameUser uid={uid}>
      <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-1 flex-col justify-center gap-5 px-5 py-8">
        <Logo />
        <div>
          <h1 className="text-title1">2단계 인증</h1>
          <p className="mt-1.5 text-body text-sub">
            {step.at === "code" && !step.qr ? "인증 앱에 보이는 번호를 넣어 주세요" : "운영자 화면은 비밀번호와 인증 앱을 함께 확인해요"}
          </p>
        </div>
        {step.at === "loading" && <Skeleton className="h-[52px] w-full" />}
        {step.at === "failed" && (
          <LoadFailed
            onRetry={() => {
              setStep({ at: "loading" });
              void check();
            }}
          />
        )}
        {step.at === "start" && (
          <>
            <p className="text-body">휴대폰에 Google Authenticator 같은 인증 앱을 먼저 설치해 주세요.</p>
            <Button size="lg" block loading={busy} onClick={() => void enroll()}>
              인증 앱 등록하기
            </Button>
            {error && (
              <p role="alert" className="text-[13px] font-semibold text-danger-text">
                {error}
              </p>
            )}
          </>
        )}
        {step.at === "code" && (
          <form onSubmit={verify} className="flex flex-col gap-4">
            {step.qr && (
              <div className="flex flex-col items-center gap-3 rounded-card bg-surface p-5">
                {/* eslint-disable-next-line @next/next/no-img-element -- 저장하지 않는 data: 그림 */}
                <img src={step.qr} alt="인증 앱으로 찍을 QR 코드" className="size-44" />
                <p className="text-center text-[13px] text-sub">
                  인증 앱에서 QR 코드를 찍거나 아래 키를 직접 넣어 주세요
                  <span className="mt-1.5 block select-all break-all font-mono text-body font-semibold text-ink">{step.secret}</span>
                </p>
              </div>
            )}
            <TextField label="인증 번호 6자리" value={code} onChange={(e) => (setCode(e.target.value), setError(""))} error={error} inputMode="numeric" autoComplete="one-time-code" maxLength={8} />
            <Button type="submit" size="lg" block loading={busy} disabled={digits.length !== 6}>
              확인하고 들어가기
            </Button>
          </form>
        )}
        <Link href="/" className="flex h-11 items-center justify-center text-body font-semibold text-sub">
          앱으로 가기
        </Link>
      </main>
    </SameUser>
  );
}
