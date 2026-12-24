"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/common/Button";
import Checkbox from "@/components/common/Checkbox";
import Modal from "@/components/common/Modal";
import { useToast } from "@/components/common/Toast";
import { signOut, takeNext, TERMS_CHANGES, TERMS_VERSION } from "@/lib/auth";
import { useSession } from "@/lib/session";
import SignupGate from "./SignupGate";
import SignupTop from "./SignupTop";
import TermsViewer from "./TermsViewer";

type Key = "age" | "terms" | "privacy";

/** A-02 약관 동의 (처음 가입) / 약관이 바뀌었을 때 재동의 */
export default function TermsAgree(props: { terms: string; privacy: string }) {
  return (
    <SignupGate>
      <Terms {...props} />
    </SignupGate>
  );
}

function Terms({ terms, privacy }: { terms: string; privacy: string }) {
  const router = useRouter();
  const toast = useToast();
  const session = useSession();
  const [checked, setChecked] = useState<Record<Key, boolean>>({ age: false, terms: false, privacy: false });
  const [view, setView] = useState<"terms" | "privacy" | null>(null);
  const [quit, setQuit] = useState(false);
  const [busy, setBusy] = useState(false);

  // 이미 가입한 회원이 예전 약관에 동의했으면 재동의 화면
  const reconsent = !!session.profile?.nickname && (session.settings?.terms_version ?? 0) > 0;
  const all = checked.age && checked.terms && checked.privacy;
  const ready = reconsent ? checked.terms && checked.privacy : all;

  const save = async () => {
    setBusy(true);
    try {
      await session.patchSettings({ terms_version: TERMS_VERSION, terms_agreed_at: new Date().toISOString() });
      // 이 브라우저에서 게스트로 참여했었다면 "가입으로 이어짐"만 남김(이용 통계). 기다리지 않고, 실패해도 가입은 그대로
      if (!reconsent) void fetch("/api/guest/signup", { method: "POST", keepalive: true }).catch(() => {});
      if (reconsent || session.profile?.nickname) router.replace(takeNext());
      else router.push("/signup/nickname");
    } catch {
      toast("저장하지 못했어요. 다시 시도해주세요.");
      setBusy(false);
    }
  };

  const row = (key: Key, label: string, viewKey?: "terms" | "privacy") => (
    <div className="flex items-center gap-2">
      <Checkbox className="flex-1" checked={checked[key]} onChange={(e) => setChecked((c) => ({ ...c, [key]: e.target.checked }))}>
        <span className="font-semibold text-navy">[필수]</span> {label}
      </Checkbox>
      {viewKey && (
        <button type="button" onClick={() => setView(viewKey)} className="h-11 px-2 text-[13px] font-semibold text-sub underline">
          보기
        </button>
      )}
    </div>
  );

  return (
    <div className="flex flex-1 flex-col">
      {reconsent ? <div className="h-12" /> : <SignupTop step={1} onBack={() => setQuit(true)} />}
      <div className="mt-6 flex-1">
        {reconsent ? (
          <>
            <h1 className="text-title1">약관이 바뀌었어요</h1>
            <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-body text-sub">
              {(TERMS_CHANGES.length ? TERMS_CHANGES : ["서비스 운영에 맞게 약관 문구를 다듬었어요."]).slice(0, 3).map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <h1 className="text-title1">MOA를 쓰려면 동의가 필요해요</h1>
            <p className="mt-2 text-body text-sub">처음 한 번만 받아요</p>
          </>
        )}
        <div className="mt-8 flex flex-col gap-1 rounded-xl bg-surface p-4 shadow-[0_0_0_1px_var(--color-line)]">
          {!reconsent && (
            <>
              <Checkbox large checked={all} onChange={(e) => setChecked({ age: e.target.checked, terms: e.target.checked, privacy: e.target.checked })}>
                전체 동의
              </Checkbox>
              <div className="my-2 h-px bg-line" />
              {row("age", "만 14세 이상이에요")}
            </>
          )}
          {row("terms", "이용약관 동의", "terms")}
          {row("privacy", "개인정보 수집·이용 동의", "privacy")}
        </div>
      </div>
      <div className="mt-6 flex flex-col gap-2">
        <Button size="lg" block disabled={!ready} loading={busy} onClick={save}>
          {reconsent ? "동의하고 계속하기" : "다음"}
        </Button>
        {reconsent && (
          <button type="button" onClick={() => router.push("/me?withdraw=1")} className="h-11 text-[13px] font-semibold text-sub">
            동의하지 않고 탈퇴하기
          </button>
        )}
      </div>
      {view && (
        <TermsViewer
          title={view === "terms" ? "이용약관" : "개인정보 수집·이용 동의"}
          source={view === "terms" ? terms : privacy}
          summary={view === "privacy"}
          onClose={() => setView(null)}
          onAgree={() => {
            setChecked((c) => ({ ...c, [view]: true }));
            setView(null);
          }}
        />
      )}
      <Modal
        open={quit}
        title="가입을 그만둘까요?"
        description="지금 그만두면 처음부터 다시 해야 해요."
        actions={[
          {
            label: "그만두기",
            danger: true,
            onClick: async () => {
              await signOut();
              router.replace("/login");
            },
          },
        ]}
        onClose={() => setQuit(false)}
      />
    </div>
  );
}
