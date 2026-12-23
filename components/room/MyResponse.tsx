"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import { MODE_NAME, roomMode, windowLabel } from "@/lib/avail";
import { restoreRoomDays } from "@/lib/availApi";
import { errorText } from "@/lib/data";
import { dateLabel, today, type DateStr } from "@/lib/time";
import { windowOf } from "./dayMap";
import type { PaneProps } from "./RoomParts";

/** 내 응답이 홈의 모임 가능일을 따라가는지, 이 방에서 직접 고친 날은 며칠인지. 원할 때만 홈 기준으로 되돌림 */
export default function MyResponse({ data, me, reload }: PaneProps) {
  const { room } = data;
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState<"all" | "pinned" | null>(null);
  const [busy, setBusy] = useState(false);
  const mine = room.room_members.find((m) => m.user_id === me);
  if (!mine || mine.guest || !mine.submitted_at) return null;
  const mode = MODE_NAME[roomMode(room)];
  const linked = !!mine.linked_at;
  const t = today();
  const pinned = data.myDays.filter((d) => d.pinned && d.date >= t && d.date <= room.range_end).map((d) => d.date);

  const run = async (days: DateStr[] | null, msg: string) => {
    setBusy(true);
    try {
      await restoreRoomDays(room.id, days);
      await reload();
      toast(msg);
      setAsk(null);
    } catch (e) {
      toast(errorText(e, "되돌리지 못했어요. 다시 시도해주세요."));
    } finally {
      setBusy(false);
    }
  };
  const valueOf = (d: DateStr) => {
    if (data.myDayOffs.includes(d)) return "불가능";
    const w = windowOf(data, me, d);
    return w ? `${windowLabel(w.start, w.end)} 가능` : "불가능";
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 w-full items-center gap-2 rounded-xl bg-surface px-4 py-2 text-left shadow-[0_0_0_1px_var(--color-line)]">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold">내 응답</span>
          <span className="block text-caption font-normal text-sub">
            {linked ? `홈의 ${mode} 가능일을 따라가요` : "홈에서 가능일을 바꿔도 그대로예요"}
            {pinned.length > 0 && ` · 직접 고친 날 ${pinned.length}일`}
          </span>
        </span>
        <Icon name="forward" size={16} className="text-sub" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="내 응답">
        <div className="flex flex-col gap-5 pb-2">
          <section>
            <h3 className="text-body font-bold">이 모임에서 직접 고친 날</h3>
            <p className="pb-2 text-caption font-normal leading-normal text-sub">홈에서 가능일을 바꿔도 이 날들은 그대로예요. 확정 모임과 겹치면 늘 빠져요.</p>
            {pinned.length ? (
              <ul className="max-h-[40dvh] overflow-y-auto">
                {pinned.map((d) => (
                  <li key={d} className="flex min-h-14 items-center gap-2 border-t border-line">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold">{dateLabel(d)}</span>
                      <span className="block text-caption font-normal text-sub">{valueOf(d)}</span>
                    </span>
                    <button type="button" disabled={busy} onClick={() => void run([d], `${dateLabel(d)}을 홈 기준으로 되돌렸어요`)} className="h-11 px-2 text-[13px] font-bold text-navy disabled:text-faint">
                      홈 기준으로
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t border-line pt-3 text-sm text-sub">직접 고친 날이 없어요.</p>
            )}
            {pinned.length > 1 && (
              <Button block variant="soft" className="mt-2" disabled={busy} onClick={() => setAsk("pinned")}>
                {pinned.length}일 모두 홈 기준으로 되돌리기
              </Button>
            )}
          </section>
          {!linked && (
            <section className="border-t border-line pt-4">
              <h3 className="text-body font-bold">응답 전체</h3>
              <p className="pb-3 text-caption font-normal leading-normal text-sub">홈에서 가능일을 바꿔도 이 응답은 그대로 둬요. 원할 때만 홈을 따라가게 할 수 있어요.</p>
              <Button block variant="outline" disabled={busy} onClick={() => setAsk("all")}>
                응답 전체를 홈 기준으로 되돌리기
              </Button>
            </section>
          )}
        </div>
      </Sheet>
      <Modal
        open={!!ask}
        stack
        title="홈 기준으로 되돌릴까요?"
        description={
          ask === "all"
            ? `이 모임방의 응답이 지금 홈의 ${mode} 가능일로 바뀌고, 앞으로 홈에서 바꾸는 것도 계속 따라가요. 직접 고친 날은 그대로 남아요.`
            : `이 모임방에서 직접 고친 ${pinned.length}일이 지금 홈의 ${mode} 가능일로 바뀌어요. 다른 모임방은 그대로예요.`
        }
        actions={[{ label: "홈 기준으로 되돌리기", onClick: () => void run(ask === "all" ? null : pinned, "홈 기준으로 되돌렸어요") }]}
        onClose={() => setAsk(null)}
      />
    </>
  );
}
