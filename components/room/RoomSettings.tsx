"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/common/Button";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import Switch from "@/components/common/Switch";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import MeetingCategory from "@/components/records/MeetingCategory";
import { MODE_NAME, type Mode } from "@/lib/avail";
import { errorText } from "@/lib/data";
import { isDateOnly, memberName, PREF_OPTIONS, prefLabel } from "@/lib/room";
import { copyOptions, hasInfo, type Episode, type RoomInfo } from "@/lib/roomCare";
import { nextRoom } from "@/lib/records/roomDraft";
import type { RoomWithMembers } from "@/lib/rooms";
import { rpc, sb } from "@/lib/supabase/client";
import { dateLabel, durationLabel } from "@/lib/time";
import { CARD, Line } from "./RoomParts";
import { BasisPick, PlayField, PrefField } from "./TimeFields";

type Props = {
  room: RoomWithMembers;
  me: string;
  isHost: boolean;
  countText: string;
  reload: () => Promise<void>;
  onMembers: () => void;
  onTransfer: () => void;
  onLeave: () => void;
  onDelete: () => void;
  info: RoomInfo | null;
  episodes: Episode[];
  onInfo: () => void;
};

/** 모임 설정. 방장만 바꿀 수 있고 멤버에게는 내용과 [나가기]만 보임 */
export default function RoomSettings({ room, me, isHost, countText, reload, onMembers, onTransfer, onLeave, onDelete, info, episodes, onInfo }: Props) {
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState<"name" | "cap" | "time" | "mode" | "date" | "series" | null>(null);
  const [busy, setBusy] = useState(false);
  const talking = !room.confirmed_date && !room.ended_at;
  const live = !room.ended_at;
  const dateOnly = isDateOnly(room);
  const joined = room.room_members.length;
  /** 정해 둔 방식은 다른 멤버가 응답한 뒤에는 못 바꿈. 아직 안 정한 방은 언제든 정할 수 있음 */
  const modeLocked = !!room.meet_mode && room.room_members.some((m) => m.submitted_at && !m.guest && m.user_id !== room.host_id);
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      setOpen(null);
      toast(done);
    } catch (e) {
      toast(errorText(e, "바꾸지 못했어요. 다시 시도해주세요."));
    } finally {
      setBusy(false);
    }
  };
  const setBasis = (time: boolean) => run(() => rpc("set_room_time", { p_room: room.id, p_use_time: time }), time ? "날짜와 시간을 맞추기로 바꿨어요" : "날짜만 맞추기로 바꿨어요");
  const edit = (k: NonNullable<typeof open>, on: boolean) => (isHost && on ? () => setOpen(k) : undefined);
  const row = (label: string, value: string, k?: NonNullable<typeof open>, on = talking) => (
    <Line title={<span className="text-sm font-normal text-sub">{label}</span>} aside={<span className="max-w-[62%] break-words text-right text-body font-semibold">{value}</span>} onClick={k && edit(k, on)} label={`${label} ${value}, 바꾸기`} />
  );
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4 pb-10 pt-1">
      {isHost && talking && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold">무엇을 맞출까요?</span>
          <BasisPick time={!dateOnly} disabled={busy} onPick={(time) => (time ? void setBasis(true) : setOpen("date"))} />
          <p className="text-caption font-normal text-sub">방장이 바꾸면 모두에게 적용돼요. 이미 낸 응답은 지워지지 않아요.</p>
        </div>
      )}
      <section aria-label="모임 정보" className={`${CARD} px-3.5`}>
        {row("방 이름", room.name, "name", live)}
        {row("작품", room.game)}
        {row("진행 방식", room.meet_mode ? MODE_NAME[room.meet_mode] : "아직 안 정함", "mode", talking && !modeLocked)}
        {row("총원", room.capacity ? `${room.capacity}명` : `${joined}명 (정하지 않음)`, "cap", live)}
        {row("플레이타임", durationLabel(room.playtime_min), "time")}
        {row("선호 시작 시간대", prefLabel(room), "time")}
        {row("최소 인원", room.min_members ? `${room.min_members}명` : "전원")}
        {row("날짜 범위", `${dateLabel(room.range_start)}~${dateLabel(room.range_end)}`)}
        {(isHost || !!room.series_id) && row("연속 모임", room.series_id ? `${room.episode}회차` : "지정 안 함", "series", true)}
      </section>
      <section aria-label="안내와 복제" className={`${CARD} px-3.5`}>
        {isHost && live && <Line title="모임 안내" sub={hasInfo(info) ? "장소, 링크, 비용, 준비물, 공지를 고쳐요" : "장소, 링크, 비용, 준비물, 공지를 멤버에게 보여 줘요"} onClick={onInfo} />}
        <Line title="모임 복제" sub="설정만 가져와 새 모임을 만들어요. 멤버와 응답은 가져오지 않아요" onClick={() => router.push(nextRoom(me, [], room.game, copyOptions(room, joined, info)))} />
      </section>
      <section aria-label="참여자" className={`${CARD} px-3.5`}>
        {isHost && live && (
          <Switch
            label="게스트 참여 허용"
            description={room.allow_guests ? "꺼도 이미 들어온 게스트는 남아 있어요" : "가입하지 않아도 링크로 들어올 수 있어요"}
            checked={!!room.allow_guests}
            onChange={(on) => !busy && void run(() => rpc("manage_guests", { p_room: room.id, p_allow: on }), on ? "이제 게스트도 링크로 들어올 수 있어요" : "새 게스트 참여를 닫았어요")}
          />
        )}
        <Line title={isHost ? "참여자 관리" : "참여자"} sub={countText} onClick={onMembers} />
        {isHost && live && room.room_members.some((m) => m.user_id !== me && !m.guest) && <Line title="방장 넘기기" onClick={onTransfer} />}
      </section>
      {talking && <MeetingCategory roomId={room.id} me={me} />}
      {live && (
        <div className="flex justify-center gap-4">
          <button type="button" onClick={onLeave} className="h-11 px-2 text-sm font-bold text-danger-text">
            모임방 나가기
          </button>
          {isHost && (
            <button type="button" onClick={onDelete} className="h-11 px-2 text-sm font-bold text-danger-text">
              모임방 삭제
            </button>
          )}
        </div>
      )}
      {(open === "name" || open === "cap") && (
        <NameSheet room={room} busy={busy} onClose={() => setOpen(null)} onSave={(name, cap) => void run(() => rpc("update_room", { p_room: room.id, p_name: name, p_capacity: cap }), "모임 설정을 바꿨어요")} />
      )}
      {open === "time" && (
        <TimeRuleSheet
          room={room}
          busy={busy}
          onClose={() => setOpen(null)}
          onSave={(play, start, end) => void run(() => rpc("set_room_time", { p_room: room.id, p_use_time: !dateOnly, p_playtime: play, p_pref_start: start, p_pref_end: end }), "시간 기준을 바꿨어요")}
        />
      )}
      {open === "series" && (
        <SeriesSheet
          room={room}
          me={me}
          episodes={episodes}
          busy={busy}
          onClose={() => setOpen(null)}
          onSave={(n) => void run(() => rpc("set_room_series", { p_room: room.id, p_episode: n }), n === null ? "연속 모임을 해제했어요" : `${n}회차로 정했어요`)}
          onJoin={(from) => void run(() => rpc("set_room_series", { p_room: room.id, p_from: from }), "앞 회차에 이어 붙였어요")}
        />
      )}
      <ModeAsk open={open === "mode"} onClose={() => setOpen(null)} onPick={(m) => void run(() => rpc("set_room_mode", { p_room: room.id, p_mode: m }), `${MODE_NAME[m]}으로 정했어요. 모두의 응답은 그대로예요`)} />
      <Modal
        open={open === "date"}
        title="날짜만 맞출까요?"
        description="모두에게 날짜 기준 추천이 보여요. 멤버가 낸 시간은 지우지 않아서 다시 켜면 그대로 돌아와요."
        actions={[
          {
            label: "날짜만 맞추기",
            onClick: () => {
              setOpen(null);
              void setBasis(false);
            },
          },
        ]}
        onClose={() => setOpen(null)}
      />
    </div>
  );
}

/** 온라인 / 오프라인 정하기. 이미 낸 응답은 그대로 */
export function ModeAsk({ open, onPick, onClose }: { open: boolean; onPick: (m: Mode) => void; onClose: () => void }) {
  return (
    <Modal
      open={open}
      title="어떻게 모이나요?"
      description="새로 응답하는 사람에게 맞는 가능일을 불러와요. 이미 낸 응답은 바뀌지 않아요."
      cancelLabel="나중에 정하기"
      actions={[
        { label: "온라인", soft: true, onClick: () => onPick("online") },
        { label: "오프라인", soft: true, onClick: () => onPick("offline") },
      ]}
      onClose={onClose}
    />
  );
}

function NameSheet({ room, busy, onClose, onSave }: { room: RoomWithMembers; busy: boolean; onClose: () => void; onSave: (name: string, cap: number) => void }) {
  const joined = room.room_members.length;
  const floor = Math.max(2, joined);
  const [name, setName] = useState(room.name);
  const [cap, setCap] = useState(Math.max(room.capacity ?? joined, floor));
  const step = (label: string, sign: string, to: number, off: boolean) => (
    <button type="button" aria-label={label} disabled={off} onClick={() => setCap(to)} className="flex size-11 items-center justify-center text-title2 disabled:text-faint">
      {sign}
    </button>
  );
  return (
    <Sheet
      open
      onClose={onClose}
      title="이름과 총원"
      footer={
        <Button size="lg" block loading={busy} disabled={name.trim() === room.name && cap === room.capacity} onClick={() => onSave(name.trim(), cap)}>
          저장
        </Button>
      }
    >
      <div className="flex flex-col gap-5 pt-1">
        <TextField label="방 이름" hint="비워 두면 작품명을 사용해요." placeholder={room.game} value={name} maxLength={20} showCount onChange={(e) => setName(e.target.value)} />
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold">총원 (방장 포함)</span>
          <div className="flex h-12 items-center justify-between rounded-lg bg-surface shadow-[inset_0_0_0_1px_var(--color-border)]">
            {step("한 명 줄이기", "−", cap - 1, cap <= floor)}
            <b aria-live="polite">{cap}명</b>
            {step("한 명 늘리기", "+", cap + 1, cap >= 20)}
          </div>
          <p className="text-caption font-normal text-sub">
            지금 {joined}명 들어와 있어요. {cap <= joined ? "총원이 다 찼어요." : `${cap - joined}자리가 남아요.`}
            {room.min_members && room.min_members >= cap ? ` 최소 인원(${room.min_members}명)은 "전원"으로 바뀌어요.` : ""}
          </p>
        </div>
      </div>
    </Sheet>
  );
}

function TimeRuleSheet({ room, busy, onClose, onSave }: { room: RoomWithMembers; busy: boolean; onClose: () => void; onSave: (play: number, start: number | null, end: number | null) => void }) {
  const now = PREF_OPTIONS.find((o) => o.start === room.pref_start && o.end === room.pref_end);
  const [play, setPlay] = useState(room.playtime_min);
  // 목록에 없는 시간대로 정한 방은 고르기 전까지 지금 값을 그대로 둠
  const [pref, setPref] = useState(now?.key ?? "");
  return (
    <Sheet
      open
      onClose={onClose}
      title="시간 기준 바꾸기"
      footer={
        <Button
          size="lg"
          block
          loading={busy}
          onClick={() => {
            const o = PREF_OPTIONS.find((x) => x.key === pref) ?? { start: room.pref_start, end: room.pref_end };
            onSave(play, o.start, o.end);
          }}
        >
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
  );
}

/** 연속 모임(회차) 지정·번호 바꾸기·해제. 다른 내용은 바뀌지 않음 */
function SeriesSheet({ room, me, episodes, busy, onClose, onSave, onJoin }: { room: RoomWithMembers; me: string; episodes: Episode[]; busy: boolean; onClose: () => void; onSave: (n: number | null) => void; onJoin: (from: string) => void }) {
  const [n, setN] = useState(room.episode ?? 1);
  const used = episodes.some((e) => e.id !== room.id && e.episode === n);
  /** 내가 방장인 다른 연속 모임의 마지막 회차들 */
  const [last, setLast] = useState<Episode[]>([]);
  useEffect(() => {
    if (room.series_id) return;
    let live = true;
    void sb()
      .from("rooms")
      .select("id,name,episode,confirmed_date,ended_at,host_id,series_id")
      .eq("host_id", me)
      .not("series_id", "is", null)
      .order("episode", { ascending: false })
      .then(({ data }) => {
        if (!live) return;
        const seen = new Set<string>();
        setLast((data ?? []).filter((e) => !seen.has(e.series_id) && seen.add(e.series_id)) as Episode[]);
      });
    return () => {
      live = false;
    };
  }, [room.series_id, me]);
  return (
    <Sheet
      open
      onClose={onClose}
      title="연속 모임"
      footer={
        <div className="flex gap-2">
          {room.series_id && (
            <Button size="lg" variant="ghost" disabled={busy} onClick={() => onSave(null)}>
              해제
            </Button>
          )}
          <Button size="lg" block loading={busy} disabled={used || (!!room.series_id && n === room.episode)} onClick={() => onSave(n)}>
            {used ? "이미 있는 회차예요" : room.series_id ? "회차 바꾸기" : `${n}회차로 지정하기`}
          </Button>
        </div>
      }
    >
      <p className="pb-3 text-[13px] leading-normal text-sub">같은 작품을 여러 번 나눠 할 때 써요. 지정하면 회차 목록이 보이고 [다음 회차 만들기]로 이어 갈 수 있어요.</p>
      <div className="flex h-12 items-center justify-between rounded-lg bg-surface shadow-[inset_0_0_0_1px_var(--color-border)]">
        <button type="button" aria-label="한 회차 줄이기" disabled={n <= 1} onClick={() => setN(n - 1)} className="flex size-11 items-center justify-center text-title2 disabled:text-faint">
          −
        </button>
        <b aria-live="polite">{n}회차</b>
        <button type="button" aria-label="한 회차 늘리기" disabled={n >= 999} onClick={() => setN(n + 1)} className="flex size-11 items-center justify-center text-title2 disabled:text-faint">
          +
        </button>
      </div>
      {last.length > 0 && (
        <div className="pt-4">
          <p className="text-[13px] font-semibold text-sub">이미 있는 연속 모임에 이어 붙이기</p>
          {last.slice(0, 5).map((e) => (
            <Line key={e.id} title={e.name} sub={`지금 ${e.episode}회차까지 있어요`} disabled={busy} onClick={() => onJoin(e.id)} />
          ))}
        </div>
      )}
    </Sheet>
  );
}

export function TransferSheet({ room, me, onClose, onPick }: { room: RoomWithMembers; me: string; onClose: () => void; onPick: (id: string, name: string) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const members = room.room_members.filter((m) => m.user_id !== me && !m.guest).map((m) => ({ id: m.user_id, name: memberName(m.profiles) }));
  const picked = members.find((m) => m.id === sel);
  return (
    <Sheet
      open
      onClose={onClose}
      title="방장 넘기기"
      footer={
        <Button size="lg" block disabled={!picked} onClick={() => picked && onPick(picked.id, picked.name)}>
          {picked ? `${picked.name}님에게 넘기기` : "멤버를 골라 주세요"}
        </Button>
      }
    >
      <p className="pb-2 text-[13px] text-sub">넘기면 나는 멤버로 남아요.</p>
      <div role="radiogroup" aria-label="새 방장">
        {members.map((m) => (
          <label key={m.id} className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-line last:border-0">
            <span className="flex size-9 items-center justify-center rounded-full bg-sky text-[13px] font-bold">{m.name.slice(0, 1)}</span>
            <span className="flex-1 text-body font-bold">{m.name}</span>
            <input type="radio" name="host" className="peer sr-only" checked={sel === m.id} onChange={() => setSel(m.id)} />
            <span aria-hidden className="size-[22px] rounded-full shadow-[inset_0_0_0_1.5px_var(--color-gray-strong)] peer-checked:shadow-[inset_0_0_0_6px_var(--color-navy)] peer-focus-visible:outline-2 peer-focus-visible:outline-navy" />
          </label>
        ))}
      </div>
    </Sheet>
  );
}
