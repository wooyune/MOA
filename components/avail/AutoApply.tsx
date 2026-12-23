"use client";

import { useState } from "react";
import Modal from "@/components/common/Modal";
import Switch from "@/components/common/Switch";
import { useToast } from "@/components/common/Toast";
import { previewApplyEvents, type ApplyPreview } from "@/lib/availApi";
import { errorText } from "@/lib/data";
import { useSession } from "@/lib/session";

/** 개인 일정 자동 반영. 온라인·오프라인 공통이고, 바꾸기 전에 추천이 달라질 모임방을 보여줌 */
export default function AutoApply({ onChanged }: { onChanged?: () => void }) {
  const toast = useToast();
  const { settings, patchSettings } = useSession();
  const on = settings?.apply_events ?? true;
  const [ask, setAsk] = useState<ApplyPreview[] | null>(null);
  const [loading, setLoading] = useState(false);

  const open = async () => {
    if (loading) return;
    setLoading(true);
    try {
      setAsk(await previewApplyEvents());
    } catch (e) {
      toast(errorText(e, "영향받는 모임방을 불러오지 못했어요. 다시 시도해주세요."));
    } finally {
      setLoading(false);
    }
  };
  const flip = async () => {
    setAsk(null);
    try {
      await patchSettings({ apply_events: !on });
      toast(on ? "개인 일정 자동 반영을 껐어요" : "개인 일정 자동 반영을 켰어요");
      onChanged?.();
    } catch (e) {
      toast(errorText(e));
    }
  };
  const moves = (ask ?? []).filter((r) => r.follows && r.days > 0);
  const stays = (ask ?? []).filter((r) => !r.follows);
  const list = (title: string, rows: [string, string, string][]) =>
    rows.length > 0 && (
      <div className="mt-3">
        <p className="text-caption font-bold">{title}</p>
        <ul className="border-t border-line text-ink">
          {rows.map(([id, name, note]) => (
            <li key={id} className="flex min-h-10 items-center gap-2 border-b border-line py-1.5">
              <span className="min-w-0 flex-1 truncate font-bold">{name}</span>
              <span className="shrink-0 text-caption text-sub">{note}</span>
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <>
      <Switch
        label="개인 일정 자동 반영"
        description={
          <>
            온라인·오프라인 모두에 적용돼요.
            <br />
            {on ? "겹치는 개인 일정 시간을 자동으로 빼요." : "개인 일정과 상관없이 정한 시간을 그대로 써요."}
          </>
        }
        checked={on}
        onChange={() => void open()}
      />
      <Modal
        open={!!ask}
        stack
        title={on ? "개인 일정 자동 반영을 끌까요?" : "개인 일정 자동 반영을 켤까요?"}
        description={
          <>
            <p>
              {on ? "개인 일정이 있어도 정한 시간 그대로 추천에 쓰여요." : "개인 일정과 겹치는 시간이 추천에서 빠져요."} 온라인과 오프라인 모두에 적용돼요.
            </p>
            {ask && !moves.length && <p className="mt-2 font-semibold text-ink">추천이 달라지는 모임방은 없어요.</p>}
            {list(
              "추천이 달라질 수 있는 모임방",
              moves.map((r) => [r.room_id, r.name, `최대 ${r.days}일`]),
            )}
            {list(
              "그대로인 모임방",
              stays.map((r) => [r.room_id, r.name, "이미 낸 응답 유지"]),
            )}
            <p className="mt-3 text-caption font-normal leading-normal">확정 모임, 불가능으로 정한 날, 모임방에서 직접 고친 날은 달라지지 않아요. 일정도 그대로예요.</p>
          </>
        }
        actions={[{ label: on ? "끄기" : "켜기", onClick: () => void flip() }]}
        onClose={() => setAsk(null)}
      />
    </>
  );
}
