"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import MeetingCategory from "@/components/records/MeetingCategory";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import { MODE_NAME } from "@/lib/avail";
import { errorText } from "@/lib/data";
import { linkLabel } from "@/lib/links";
import { isDateOnly, memberName } from "@/lib/room";
import { rpc } from "@/lib/supabase/client";
import { dateLabel, dday, durationLabel, endLabel, hhmm } from "@/lib/time";
import ExportSheet from "@/components/calendar/ExportSheet";
import { fromRoom } from "@/lib/calendar";
import { CARD, Line, Note, Pairs } from "./RoomParts";
import NextRoom, { SeriesCard } from "./NextRoom";
import RoomInfoCard from "./RoomInfoCard";
import RoomLinks from "./RoomLinks";
import type { RoomData } from "./useRoomData";

export type ConfirmedOver = "manage" | "change" | "send" | null;

/** 확정된 모임(끝난 모임은 읽기 전용). 아래 주 버튼은 부르는 쪽(RoomFlow)이 그림 */
export default function RoomConfirmed({
  data,
  me,
  guest,
  ended,
  people,
  over,
  setOver,
  reload,
  onSettings,
  onInfo,
  onMove,
  onNext,
}: {
  data: RoomData;
  me: string;
  guest: boolean;
  ended: boolean;
  people: ReactNode;
  over: ConfirmedOver;
  setOver: (o: ConfirmedOver) => void;
  reload: () => Promise<void>;
  onSettings: () => void;
  /** 모임 안내 고치기 (방장) */
  onInfo?: () => void;
  /** 날짜·시간 바꾸기 (방장) */
  onMove: () => void;
  onNext: () => void;
}) {
  const { room } = data;
  const toast = useToast();
  const [reason, setReason] = useState("");
  /** 다시 조율하기 확인. 변경 요청에서 왔으면 그 요청 번호 */
  const [redo, setRedo] = useState<{ request: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const isHost = room.host_id === me;
  const links = data.info?.links ?? [];

  useEffect(() => {
    const open = () => setOver("send");
    window.addEventListener("moa:change-request", open);
    return () => window.removeEventListener("moa:change-request", open);
  }, [setOver]);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast(done);
      setOver(null);
      setRedo(null);
      await reload();
      return true;
    } catch (e) {
      toast(errorText(e, "처리하지 못했어요. 다시 시도해주세요."));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const date = room.confirmed_date!;
  const start = room.confirmed_start!;
  const dateOnly = isDateOnly(room);
  const nameOf = (id: string | null) => memberName(room.room_members.find((m) => m.user_id === id)?.profiles);
  const requests = isHost && !ended ? data.requests : [];

  return (
    <>
      {/* PC: 왼쪽은 일정 · 바로가기 · 안내, 오른쪽은 사람과 내 할 일 */}
      <div className="flex flex-col gap-4 md:grid md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:items-start md:gap-5">
        <div className="flex min-w-0 flex-col gap-4">
          <section className={`${CARD} flex flex-col gap-3.5 px-[18px] py-5`}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] text-sub">{ended ? "지난 모임" : "확정된 일정"}</p>
                <h2 className="mt-1 text-title1">
                  {dateLabel(date)}
                  <br />
                  {dateOnly ? "시간 미정" : `${hhmm(start)}~${endLabel(start + room.playtime_min)}`}
                </h2>
              </div>
              {!ended && <span className="shrink-0 rounded-full bg-lime px-3 py-1 text-sm font-bold">{dday(date)}</span>}
            </div>
            {isHost && !ended && dateOnly && (
              <Button block variant="soft" onClick={onMove}>
                시작 시간 정하기
              </Button>
            )}
            {links.length > 0 && (
              <div className="flex flex-col gap-2 border-t border-line pt-3.5">
                <h3 className="text-[13px] font-semibold text-sub">모임 바로가기</h3>
                <RoomLinks links={links} />
              </div>
            )}
            <div className="border-t border-line pt-3">
              <Pairs
                rows={[
                  ["작품", room.game],
                  ["플레이타임", durationLabel(room.playtime_min)],
                  ...(room.meet_mode ? ([["방식", MODE_NAME[room.meet_mode]]] as [string, string][]) : []),
                  ["방장", nameOf(room.host_id)],
                ]}
              />
            </div>
          </section>

          {requests.map((r) => (
            <button key={r.id} type="button" onClick={() => setOver("change")} className="rounded-xl bg-surface p-4 text-left shadow-[inset_0_0_0_2px_var(--color-navy)]">
              <span className="block text-body font-bold">{nameOf(r.user_id)}님이 변경을 요청했어요</span>
              {r.reason && <span className="mt-1 block break-words text-[13px] text-sub">“{r.reason}”</span>}
            </button>
          ))}

          <RoomInfoCard info={data.info} onEdit={onInfo} linksAbove />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <section className={`${CARD} px-3.5`}>
            {people}
            {guest ? (
              <Line title="캘린더에 저장하려면" sub={`가입하면 다음 모임부터 확정 일정이 내 캘린더에 들어가고 ${dateOnly ? "당일 아침에" : "30분 전에"} 알려 드려요`} />
            ) : (
              !ended &&
              (data.inCalendar ? (
                <Line title="내 캘린더에 들어갔어요" sub={`${dateOnly ? "당일 오전 9시에" : "시작 30분 전에"} 알려 드려요`} aside={<Icon name="check" size={18} className="text-navy" />} />
              ) : (
                <Line title="내 캘린더에 넣기" sub="아직 내 캘린더에 없는 모임이에요" onClick={() => !busy && void run(() => rpc("add_my_meeting", { p_room: room.id }), "내 캘린더에 넣었어요")} />
              ))
            )}
            {!ended && <Line title="다른 캘린더에도 추가" sub="Google · Apple 캘린더, 일정 파일" onClick={() => setExporting(true)} />}
          </section>
          {guest && (
            <Link href="/login?mode=signup" className="flex h-11 items-center justify-center rounded-lg bg-sky-light text-body font-bold">
              회원가입하기
            </Link>
          )}
          {!guest && <MeetingCategory roomId={room.id} me={me} />}
          {!guest && <SeriesCard room={room} episodes={data.episodes} onNext={isHost ? onNext : undefined} />}
          {!guest && <NextRoom room={room} me={me} info={data.info} onNext={onNext} />}
          {ended && <p className="text-[13px] text-sub">끝난 모임은 기록으로 남아요. 고치거나 지울 수 없어요.</p>}
        </div>
      </div>

      <Sheet open={over === "manage"} onClose={() => setOver(null)} title="확정 일정 관리">
        <Line
          title={dateOnly ? "시작 시간 정하기 · 날짜 바꾸기" : "날짜 · 시간 바꾸기"}
          sub="확정은 그대로 두고 모두의 캘린더에서 바꿔요"
          onClick={() => {
            setOver(null);
            onMove();
          }}
        />
        <Line title="다시 조율하기" sub="확정을 취소하고 조율로 돌아가요. 모두의 응답은 그대로예요" onClick={() => setRedo({ request: null })} />
        {onInfo && (
          <Line
            title="모임 안내 수정"
            sub="장소, 링크, 비용, 준비물, 공지"
            onClick={() => {
              setOver(null);
              onInfo();
            }}
          />
        )}
        <Line
          title="모임 설정"
          onClick={() => {
            setOver(null);
            onSettings();
          }}
        />
      </Sheet>

      <Sheet open={over === "change" && requests.length > 0} onClose={() => setOver(null)} title="변경 요청">
        <p className="pb-2 text-[13px] leading-normal text-sub">다시 조율하면 확정 일정이 모두의 캘린더에서 빠져요. 낸 응답은 그대로 남아요.</p>
        {requests.map((r) => (
          <div key={r.id} className="flex flex-col gap-2 border-t border-line py-3">
            <p className="text-body font-bold">{nameOf(r.user_id)}님</p>
            {r.reason && <Note>“{r.reason}”</Note>}
            <div className="flex gap-2">
              <Button variant="ghost" block disabled={busy} onClick={() => run(() => rpc("resolve_change", { p_request: r.id, p_keep: true }), "확정 일정을 그대로 두기로 했어요")}>
                그대로 두기
              </Button>
              <Button block disabled={busy} onClick={() => setRedo({ request: r.id })}>
                다시 조율하기
              </Button>
            </div>
          </div>
        ))}
      </Sheet>

      <Sheet
        open={over === "send"}
        onClose={() => setOver(null)}
        title="일정 변경 요청"
        footer={
          <Button
            size="lg"
            block
            loading={busy}
            onClick={async () => {
              if (await run(() => rpc("request_change", { p_room: room.id, p_reason: reason.trim() }), "방장에게 변경을 요청했어요")) setReason("");
            }}
          >
            변경 요청 보내기
          </Button>
        }
      >
        <p className="pb-3 text-[13px] leading-normal text-sub">방장에게 전해져요. 방장이 정하기 전까지 확정 일정은 그대로예요.</p>
        <TextField label="이유 (선택)" placeholder="적지 않아도 돼요" value={reason} maxLength={60} showCount onChange={(e) => setReason(e.target.value)} />
      </Sheet>

      <Modal
        open={!!redo}
        title="다시 조율할까요?"
        description="확정 일정이 모두의 캘린더에서 빠지고 알림이 가요. 낸 응답은 그대로라 다시 입력하지 않아도 돼요. 나의 기록에 직접 쓴 내용은 지워지지 않아요."
        actions={[
          {
            label: "다시 조율하기",
            onClick: () => {
              const id = redo?.request ?? null;
              setRedo(null);
              void run(() => (id === null ? rpc("cancel_confirm", { p_room: room.id }) : rpc("resolve_change", { p_request: id, p_keep: false })), "다시 조율을 시작했어요. 모두의 응답은 그대로예요");
            },
          },
        ]}
        onClose={() => setRedo(null)}
      />
      {exporting && (
        <ExportSheet
          event={fromRoom(room, dateOnly)}
          details={[
            ...(data.info?.place || data.info?.bring ? [{ label: "장소 · 준비물도 넣기", hint: "공유하는 캘린더라면 다른 사람에게 보일 수 있어요", place: data.info.place, note: data.info.bring && `준비물: ${data.info.bring}` }] : []),
            ...(links.length ? [{ label: "접속 링크도 넣기", hint: `${links.map(linkLabel).join(", ")}. 캘린더를 보는 누구나 열 수 있어요`, note: links.map((l) => `${linkLabel(l)}: ${l.url}`).join("\n") }] : []),
          ]}
          onClose={() => setExporting(false)}
        />
      )}
    </>
  );
}
