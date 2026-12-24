"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/common/Button";
import { useToast } from "@/components/common/Toast";
import { takeNext } from "@/lib/auth";
import { asActive } from "@/lib/schedule";
import { useSession } from "@/lib/session";
import RoutineEditor, { useRoutineState } from "./RoutineEditor";
import SignupGate from "./SignupGate";
import SignupTop from "./SignupTop";

export const WELCOME_KEY = "moa:welcome";

/** A-04 루틴 설정 */
export default function RoutineStep() {
  return (
    <SignupGate>
      <Routine />
    </SignupGate>
  );
}

function Routine() {
  const router = useRouter();
  const toast = useToast();
  const session = useSession();
  const state = useRoutineState(session.settings?.routine);
  const [busy, setBusy] = useState(false);

  const finish = async (save: boolean) => {
    setBusy(true);
    try {
      if (save) await session.patchSettings({ routine: asActive(state.rules) });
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
      />
      <div className="mt-6 flex-1">
        <h1 className="text-title1">평소 언제 게임할 수 있어요?</h1>
        <p className="mb-6 mt-2 text-body text-sub"><b className="font-semibold text-ink">시작부터 끝까지 플레이할 수 있는 시간</b>을 골라요. 14시~22시면 8시간 모임은 14시에 시작하는 것만 추천받아요.</p>
        <RoutineEditor state={state} />
      </div>
      <div className="mt-6 flex flex-col gap-2">
        <Button size="lg" block disabled={state.empty} loading={busy} onClick={() => finish(true)}>
          완료
        </Button>
        <Button size="lg" variant="outline" block disabled={busy} onClick={() => finish(false)}>
          나중에 할게요
        </Button>
        <p className="text-center text-caption font-normal text-sub">지금 건너뛰면 모임방마다 가능 시간을 선택해요. 평소 플레이 가능 시간은 내 정보에서 언제든 정할 수 있어요.</p>
      </div>
    </div>
  );
}
