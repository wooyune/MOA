"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/common/Button";
import { useToast } from "@/components/common/Toast";
import { takeNext } from "@/lib/auth";
import { useSession } from "@/lib/session";
import RoutineEditor, { useRoutineState } from "./RoutineEditor";
import SignupTop from "./SignupTop";

export const WELCOME_KEY = "moa:welcome";

/** A-04 루틴 설정 */
export default function RoutineStep() {
  const router = useRouter();
  const toast = useToast();
  const session = useSession();
  const state = useRoutineState(session.settings?.routine);
  const [busy, setBusy] = useState(false);

  const finish = async (save: boolean) => {
    setBusy(true);
    try {
      if (save) await session.patchSettings({ routine: state.rules });
      sessionStorage.setItem(WELCOME_KEY, "1");
      router.replace(takeNext());
    } catch {
      toast("저장하지 못했어요. 다시 시도해주세요.");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <SignupTop
        step={3}
        onBack={() => router.push("/signup/nickname")}
        right={
          <button type="button" onClick={() => finish(false)} className="h-11 px-2 text-sm font-semibold text-sub">
            건너뛰기
          </button>
        }
      />
      <div className="mt-6 flex-1">
        <h1 className="text-title1">평소 언제 게임하세요?</h1>
        <p className="mb-6 mt-2 text-body text-sub">모임방에 들어가면 이 시간이 &apos;가능&apos;으로 미리 채워져요</p>
        <RoutineEditor state={state} />
      </div>
      <Button size="lg" block className="mt-6" disabled={state.empty} loading={busy} onClick={() => finish(true)}>
        완료
      </Button>
    </div>
  );
}
