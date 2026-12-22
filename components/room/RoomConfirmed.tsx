"use client";

import { useEffect, useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import { errorText } from "@/lib/data";
import { isDateOnly, memberName, playLabel } from "@/lib/room";
import { rpc } from "@/lib/supabase/client";
import { dateLabel, dday, endLabel, hhmm } from "@/lib/time";
import RepeatRoom from "./RepeatRoom";
import MeetingCategory from "@/components/records/MeetingCategory";
import { BottomBar, type PaneProps } from "./RoomParts";

/** R-05 모임방 상세: 확정 후 (끝난 모임은 읽기 전용) */
export default function RoomConfirmed(props: PaneProps & { ended: boolean }) {
  const { data, me, isHost, reload, ended } = props;
  const { room } = data;
  const toast = useToast();
  const [reqOpen, setReqOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [cancel, setCancel] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const open = () => setReqOpen(true);
    window.addEventListener("moa:change-request", open);
    return () => window.removeEventListener("moa:change-request", open);
  }, []);

  const date = room.confirmed_date!;
  const start = room.confirmed_start!;
  const dateOnly = isDateOnly(room);
  const names = new Map(room.room_members.map((m) => [m.user_id, memberName(m.profiles)]));
  const myPending = data.requests.some((r) => r.user_id === me);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast(done);
      await reload();
    } catch (e) {
      toast(errorText(e, "처리하지 못했어요. 다시 시도해주세요."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4 pt-1 md:max-w-2xl md:pt-4">
      <section className="rounded-card bg-navy p-5 text-white">
        <p className="flex items-center gap-2 text-caption font-bold">
          <span className="rounded-full bg-lime px-2 py-0.5 font-extrabold text-ink">{ended ? "지난 모임" : `확정 · ${dday(date)}`}</span>
        </p>
        <p className="pt-3 text-title1">{dateLabel(date)}</p>
        {!dateOnly && (
          <p className="text-title2">
            {hhmm(start)} ~ {endLabel(start + room.playtime_min, { short: true })}
          </p>
        )}
        <p className="pt-2 text-sm text-white/80">
          {room.game} · {playLabel(room)} · {room.room_members.length}명
        </p>
        {!ended && (
          <div className="mt-3 flex flex-col gap-1 border-t border-white/20 pt-3 text-caption font-normal text-white/85">
            <p className="flex items-center gap-1.5">
              <Icon name="check" size={14} className="text-lime" /> 회원의 캘린더에 들어갔어요
            </p>
            <p className="flex items-center gap-1.5">
              <Icon name="bell" size={14} className="text-lime" /> {dateOnly ? "당일 오전 9시에" : "시작 30분 전에"} 알려드려요
            </p>
          </div>
        )}
      </section>

      <RepeatRoom room={room} me={me}/>
      <MeetingCategory roomId={room.id} me={me} />

      {isHost &&
        !ended &&
        data.requests.map((r) => (
          <section key={r.id} className="rounded-xl bg-surface p-4 shadow-[inset_0_0_0_1.5px_var(--color-navy)]">
            <p className="text-body font-bold">{names.get(r.user_id) ?? "멤버"}님이 {dateOnly ? "날짜" : "시간"} 변경을 요청했어요</p>
            {r.reason && <p className="pt-1 text-sm text-sub">&quot;{r.reason}&quot;</p>}
            <div className="flex gap-2 pt-3">
              <Button variant="ghost" block disabled={busy} onClick={() => run(() => rpc("resolve_change", { p_request: r.id, p_keep: true }), "일정을 그대로 두기로 했어요")}>
                그대로 두기
              </Button>
              <Button block disabled={busy} onClick={() => run(() => rpc("resolve_change", { p_request: r.id, p_keep: false }), "다시 협의하기로 했어요")}>
                다시 협의하기
              </Button>
            </div>
          </section>
        ))}


      {ended ? (
        <p className="text-caption font-normal text-sub">끝난 모임은 기록으로 남아요. 고치거나 지울 수 없어요.</p>
      ) : (
        <BottomBar>
          {isHost ? (
            <button type="button" onClick={() => setCancel(true)} className="h-11 text-body font-bold text-danger-text md:px-4">
              확정 취소
            </button>
          ) : (
            <Button size="lg" variant="soft" block onClick={() => setReqOpen(true)} className="md:max-w-[320px]">
              {myPending ? "변경 요청 다시 보내기" : "변경 요청"}
            </Button>
          )}
        </BottomBar>
      )}

      <Sheet
        open={reqOpen}
        onClose={() => setReqOpen(false)}
        title={`${dateOnly ? "날짜" : "시간"} 변경을 요청할까요?`}
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setReqOpen(false)}>
              취소
            </Button>
            <Button
              block
              loading={busy}
              onClick={async () => {
                await run(() => rpc("request_change", { p_room: room.id, p_reason: reason.trim() }), "방장에게 변경 요청을 보냈어요");
                setReqOpen(false);
                setReason("");
              }}
            >
              요청 보내기
            </Button>
          </div>
        }
      >
        <p className="pb-3 text-[13px] leading-normal text-sub">방장에게 알림이 가요. 방장이 다시 협의하기로 하면 확정이 풀려요.</p>
        <TextField label="사유 (선택)" placeholder="예: 그날 야근이 생겼어요" value={reason} maxLength={60} showCount onChange={(e) => setReason(e.target.value)} />
      </Sheet>

      <Modal
        open={cancel}
        title="확정을 취소할까요?"
        description="멤버 캘린더에서 일정이 지워지고 다시 협의 중으로 돌아가요."
        cancelLabel="닫기"
        actions={[
          {
            label: "확정 취소",
            danger: true,
            onClick: () => {
              setCancel(false);
              void run(() => rpc("cancel_confirm", { p_room: room.id }), "확정을 취소했어요");
            },
          },
        ]}
        onClose={() => setCancel(false)}
      />
    </div>
  );
}
