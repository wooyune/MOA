"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import { errorText } from "@/lib/data";
import { isDateOnly, PREF_OPTIONS, prefLabel, type RoomRow } from "@/lib/room";
import { rpc } from "@/lib/supabase/client";
import { durationLabel } from "@/lib/time";
import { PlayField, PrefField } from "./TimeFields";

type Props = { room: RoomRow; isHost: boolean; reload: () => Promise<void> };

/** 추천 후보 오른쪽 위 [시간 포함]. 방 전체 설정이라 방장만 바꾸고, 멤버에게는 지금 기준만 보임 */
export function RoomTimeToggle({ room, isHost, reload }: Props) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const on = !isDateOnly(room);
  if (!isHost) return <span className="shrink-0 text-caption font-semibold text-sub">{on ? "시간 포함" : "날짜만"}</span>;
  const flip = async () => {
    setBusy(true);
    try {
      await rpc("set_room_time", { p_room: room.id, p_use_time: !on });
      await reload();
      toast(on ? "날짜만으로 추천해요" : "시간까지 포함해서 추천해요");
    } catch (e) {
      toast(errorText(e, "바꾸지 못했어요. 다시 시도해주세요."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" role="switch" aria-checked={on} aria-label="시간 포함해서 추천받기" disabled={busy} onClick={flip} className="flex h-11 shrink-0 items-center gap-2 disabled:opacity-60">
      <span className="text-[13px] font-semibold">시간 포함</span>
      <span aria-hidden className={`flex h-7 w-12 rounded-full p-[3px] transition-colors ${on ? "justify-end bg-navy" : "justify-start bg-border"}`}>
        <span className={`size-[22px] rounded-full ${on ? "bg-lime" : "bg-surface"}`} />
      </span>
    </button>
  );
}

/** 시간 포함일 때 지금 기준 한 줄 + 방장은 [바꾸기] */
export function RoomTimeLine({ room, isHost, reload }: Props) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = PREF_OPTIONS.find((o) => o.start === room.pref_start && o.end === room.pref_end)?.key ?? "any";
  const [play, setPlay] = useState(room.playtime_min);
  const [pref, setPref] = useState(now);
  const save = async () => {
    const o = PREF_OPTIONS.find((x) => x.key === pref)!;
    setBusy(true);
    try {
      await rpc("set_room_time", { p_room: room.id, p_use_time: true, p_playtime: play, p_pref_start: o.start, p_pref_end: o.end });
      await reload();
      setOpen(false);
      toast("시간 기준을 바꿨어요");
    } catch (e) {
      toast(errorText(e, "바꾸지 못했어요. 다시 시도해주세요."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-2 text-caption font-normal text-sub">
      <span>
        플레이 {durationLabel(room.playtime_min)} · 선호 {prefLabel(room)}
      </span>
      {isHost && (
        <button
          type="button"
          onClick={() => {
            setPlay(room.playtime_min);
            setPref(now);
            setOpen(true);
          }}
          className="flex min-h-11 items-center px-1 font-bold text-navy"
        >
          바꾸기
        </button>
      )}
      {open && (
        <Sheet
          open
          onClose={() => setOpen(false)}
          title="시간 기준 바꾸기"
          footer={
            <Button block loading={busy} onClick={save}>
              저장
            </Button>
          }
        >
          <div className="flex flex-col gap-5 pt-1">
            <PlayField play={play} setPlay={setPlay} />
            <PrefField pref={pref} setPref={setPref} />
            <p className="text-caption font-normal text-sub">멤버가 이미 제출한 시간은 그대로 두고 추천만 다시 계산해요.</p>
          </div>
        </Sheet>
      )}
    </div>
  );
}
