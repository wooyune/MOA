"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/common/Button";
import { useToast } from "@/components/common/Toast";
import { validNickname } from "@/lib/nickname";
import { rpc } from "@/lib/supabase/client";
import { useSession } from "@/lib/session";
import NicknameFields, { useNicknameForm } from "./NicknameForm";
import SignupGate from "./SignupGate";
import SignupTop from "./SignupTop";

/** A-03 닉네임 설정 */
export default function NicknameStep() {
  const session = useSession();
  const kakao = session.profile?.kakao_nickname;
  return (
    <SignupGate>
      <Inner initialNick={session.profile?.nickname ?? (validNickname(kakao) ? kakao : "")} initialTag={session.profile?.tag ?? ""} />
    </SignupGate>
  );
}

function Inner({ initialNick, initialTag }: { initialNick: string; initialTag: string }) {
  const router = useRouter();
  const toast = useToast();
  const session = useSession();
  const form = useNicknameForm(initialNick, initialTag);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const r = await rpc<string>("set_profile", { p_nick: form.nickname, p_tag: form.tag });
      if (r === "nick_taken") {
        form.markNickTaken();
        setBusy(false);
        return;
      }
      if (r === "taken") {
        const s = await rpc<{ suggestions: string[] }>("check_tag", { p_nick: form.nickname, p_tag: form.tag });
        form.markTaken(s.suggestions);
        setBusy(false);
        return;
      }
      await session.refresh();
      router.push("/signup/routine");
    } catch {
      toast("저장하지 못했어요. 다시 시도해주세요.");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <SignupTop step={2} onBack={() => router.push("/signup/terms")} />
      <div className="mt-6 flex-1">
        <h1 className="text-title1">친구가 나를 찾을 이름을 정해요</h1>
        <p className="mb-7 mt-2 text-body text-sub">나중에 내 정보에서 바꿀 수 있어요</p>
        <NicknameFields form={form} profile={session.profile} />
      </div>
      <Button size="lg" block className="mt-6" disabled={!form.valid} loading={busy} onClick={save}>
        다음
      </Button>
    </div>
  );
}
