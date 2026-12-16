"use client";

import { useState } from "react";
import Link from "next/link";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import { useToast } from "@/components/common/Toast";
import { errorText } from "@/lib/data";
import { durationLabel, hhmm, endLabel } from "@/lib/time";
import { useSession } from "@/lib/session";
import { rpc } from "@/lib/supabase/client";
import { BottomBar, type PaneProps } from "./RoomParts";

/**
 * 등록 전(R-03 앞): 링크·초대로 들어오면 "참여만" 상태.
 * [내 캘린더로 등록]을 눌러야 루틴과 내 일정이 이 방 계산에 들어가요. 그 전에는 내 캘린더를 방에 내보내지 않아요.
 */
export default function RoomRegister({ data, calc, reload }: PaneProps) {
  const { room } = data;
  const { settings } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const hasRoutine = !!settings?.routine?.length;

  const register = async () => {
    setBusy(true);
    try {
      await rpc("register_room", { p_room: room.id });
      await reload();
      toast("내 캘린더로 등록했어요");
    } catch (e) {
      toast(errorText(e, "등록하지 못했어요. 다시 시도해주세요."));
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4 pt-1 md:pt-4">
      <section className="flex flex-col gap-3 rounded-card bg-surface px-5 py-5 shadow-[0_0_0_1px_var(--color-line)]">
        <span className="flex size-11 items-center justify-center rounded-full bg-lime">
          <Icon name="room" size={24} className="text-navy" />
        </span>
        <h2 className="text-title2">내 캘린더로 등록할까요?</h2>
        <p className="text-body leading-normal text-sub">
          등록하면 {hasRoutine ? "내 루틴" : "하루 종일"}에서 내 캘린더 일정을 뺀 시간으로 이 방의 후보를 계산해요. 일정 제목은 보이지 않고 다른 멤버에게는 회색 &quot;불가능&quot;으로만 보여요.
        </p>
        <ul className="flex flex-col gap-1.5 rounded-xl bg-fill/60 px-4 py-3 text-caption font-normal text-sub">
          <li>
            <b className="font-semibold text-ink">{room.game}</b> · 플레이 {durationLabel(room.playtime_min)}
            {room.pref_start != null && room.pref_end != null && (
              <>
                {" "}
                · 선호 시작 {hhmm(room.pref_start)} ~ {endLabel(room.pref_end, { short: true })}
              </>
            )}
          </li>
          <li>
            지금 {calc.n}명 등록 · {calc.unseen.length}명 등록 전
          </li>
        </ul>
        {!hasRoutine && (
          <p className="text-caption font-normal text-sub">
            루틴이 없어서 하루 종일 되는 것으로 계산돼요.{" "}
            <Link href="/me?routine=1" className="font-semibold text-navy underline underline-offset-2">
              루틴 먼저 정하기
            </Link>
          </p>
        )}
      </section>

      <BottomBar>
        <Button size="lg" block loading={busy} onClick={register} className="md:max-w-[320px]">
          내 캘린더로 등록
        </Button>
      </BottomBar>
    </div>
  );
}
