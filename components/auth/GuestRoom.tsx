"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Button from "@/components/common/Button";
import Modal from "@/components/common/Modal";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import DayPicker from "@/components/room/DayPicker";
import RoomDates from "@/components/room/RoomDates";
import RoomInput from "@/components/room/RoomInput";
import RoomStatus from "@/components/room/RoomStatus";
import RoutineEditor, { useRoutineState } from "@/components/signup/RoutineEditor";
import { computeRoom, isDateOnly, playLabel, whenLabel, type AvailRow } from "@/lib/room";
import type { RoomWithMembers } from "@/lib/rooms";
import { slotRows, type Slot } from "@/lib/roomGuests";
import { prefillRows, type SlotMap } from "@/lib/schedule";
import { DAY, shortDate, today, type DateStr } from "@/lib/time";

type View = { me: string; room: RoomWithMembers; avail: AvailRow[]; recovery?: string };
const errors: Record<string, string> = {
  nickname: "한글, 영문, 숫자, 공백, -와 _로 1~16자 닉네임을 적어 주세요.",
  duplicate: "이 방에서 이미 쓰는 닉네임이에요.",
  closed: "지금은 새 게스트를 받지 않아요.",
  invalid: "닉네임과 일회용 코드를 확인해 주세요.",
  confirmed: "이미 확정된 모임이에요. 새로고침해 주세요.",
  gone: "삭제되었거나 끝난 모임이에요.",
  slots: "시간 범위를 다시 확인해 주세요.",
};

export default function GuestRoom({ code, canJoin, canReturn, onBack }: { code: string; canJoin: boolean; canReturn: boolean; onBack: () => void }) {
  const [view, setView] = useState<View | null>(null);
  const [resume, setResume] = useState(!canJoin);
  const [name, setName] = useState("");
  const [recovery, setRecovery] = useState("");
  const [issued, issue] = useState("");
  const [busy, wait] = useState(canReturn);
  const [editing, edit] = useState(false);
  const [message, say] = useState("");
  const [leaving, leave] = useState(false);
  const choice = useRoutineState(null);
  const [days, setDays] = useState<DateStr[]>([]);
  const toast = useToast();
  const serial = useRef(0);
  const request = useCallback(
    async (action: string, fields: Record<string, unknown> = {}) => {
      const ticket = ++serial.current;
      const res = await fetch("/api/guest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, action, ...fields }),
      });
      const data = await res.json();
      if (ticket !== serial.current) return;
      if (!res.ok) {
        if (action === "read" && ["invalid", "gone"].includes(data.error)) {
          setView(null);
          issue("");
          edit(false);
          setResume(!canJoin);
          if (data.error === "gone") say(errors.gone);
          return;
        }
        throw new Error(errors[data.error] ?? "연결하지 못했어요. 다시 시도해 주세요.");
      }
      if (data.left) {
        location.reload();
        return;
      }
      if (data.recovery) issue(data.recovery);
      setView(data);
      setRecovery("");
      say("");
    },
    [code, canJoin],
  );
  const run = async (action: string, fields?: Record<string, unknown>) => {
    wait(true);
    say("");
    try {
      await request(action, fields);
      if (["join", "recover", "save"].includes(action)) window.scrollTo(0, 0);
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  };
  useEffect(() => {
    if (!canReturn) return;
    const timer = setTimeout(() => {
      void request("read")
        .catch(() => say("재접속에 실패했어요. 다시 시도해 주세요."))
        .finally(() => wait(false));
    }, 0);
    return () => clearTimeout(timer);
  }, [canReturn, request]);
  const active = !!view;
  useEffect(() => {
    if (!active || busy || editing) return;
    const refresh = () => {
      if (!document.hidden) void request("read").catch(() => say("최신 시간을 불러오지 못했어요."));
    };
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [active, busy, editing, request]);
  const error = message && (
    <p role="alert" className="text-sm text-danger-text">
      {message}
    </p>
  );
  if (!view)
    return (
      <form
        className="flex flex-col gap-4 md:rounded-card md:bg-surface md:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void run(resume ? "recover" : "join", { name, recovery: recovery.trim().toLowerCase() });
        }}
      >
        <h1 className="text-title1">{resume ? "게스트로 다시 들어가기" : "게스트로 참여하기"}</h1>
        <p className="text-sm text-sub">
          {resume
            ? "다른 기기에서 들어오려면 마지막으로 받은 코드를 입력하세요. 사용하면 이전 기기는 로그아웃돼요."
            : "이 방에만 사용할 닉네임을 정해 주세요. 멤버에게 닉네임과 가능 시간이 보이고 방을 삭제하면 게스트 정보도 지워져요."}
        </p>
        <TextField label="방 닉네임" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} required />
        {resume && (
          <TextField
            label="일회용 재접속 코드"
            type="password"
            autoComplete="one-time-code"
            value={recovery}
            onChange={(e) => setRecovery(e.target.value)}
            required
          />
        )}
        {error}
        <Button type="submit" loading={busy} disabled={!name.trim() || (resume && !recovery.trim())}>
          {resume ? "다시 들어가기" : "참여하고 코드 받기"}
        </Button>
        {canJoin && canReturn && (
          <Button
            type="button"
            variant="soft"
            onClick={() => {
              setResume(!resume);
              say("");
            }}
          >
            {resume ? "처음 참여해요" : "이미 참여했어요"}
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={onBack}>
          초대로 돌아가기
        </Button>
      </form>
    );
  const { room, me, avail } = view;
  const mine = room.room_members.find((m) => m.user_id === me)!;
  const dateOnly = isDateOnly(room);
  const slots = dateOnly ? days.map((date) => ({ date, start_min: 0, end_min: DAY })) : choice.empty ? [] : prefillRows(choice.rules, room.range_start > today() ? room.range_start : today(), room.range_end, room.playtime_min);
  const save = async (rows: Slot[]) => {
    await request("save", { slots: rows });
  };
  const changeMode = (next: boolean) => {
    edit(next);
    window.scrollTo(0, 0);
  };
  const pane = {
    me,
    isHost: false,
    data: { room, avail, busy: [], myEvents: [], myDayOffs: [], requests: [] },
    calc: computeRoom(room, room.room_members, avail, []),
    reload: () => request("read"),
    onKick: () => {},
    onMember: () => {},
    guestSave: (m: SlotMap) => save(slotRows(m)),
  };
  return (
    <div data-guest-room className="flex min-w-0 flex-1 flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-caption font-bold text-navy">게스트 · {mine.profiles.nickname}</p>
          <h1 className="break-all text-title1">{room.name}</h1>
        </div>
        <Button size="sm" variant="soft" loading={busy} onClick={() => run("read")}>
          새로고침
        </Button>
      </header>
      <p className="text-sm text-sub">
        {room.game} · {playLabel(room)} · {shortDate(room.range_start)} ~ {shortDate(room.range_end)}
      </p>
      <details className="rounded-xl bg-surface px-4 py-3 text-sm">
        <summary className="cursor-pointer font-semibold">
          참여 {room.room_members.length}/{pane.calc.total}명 · 게스트 관리
        </summary>
        <p className="my-3 break-words">{room.room_members.map((m) => m.profiles.nickname + (m.guest ? " (게스트)" : "")).join(" · ")}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="soft" disabled={busy} onClick={() => run("rotate")}>
            코드 재발급
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run("forget")}>
            이 기기에서 로그아웃
          </Button>
          <Button size="sm" variant="ghost" onClick={() => leave(true)}>
            모임 나가기
          </Button>
        </div>
        <p className="mt-2 text-caption text-sub">재발급하면 이전 코드는 만료돼요. 로그아웃 전에 코드를 보관하세요.</p>
      </details>
      {error}
      {issued && (
        <section className="space-y-2 rounded-xl bg-sky-light p-4">
          <h2 className="font-bold">일회용 재접속 코드를 저장해 주세요</h2>
          <p className="text-sm">
            같은 기기에서는 초대 링크에서 게스트 버튼을 누르면 바로 들어올 수 있어요. 다른 기기에서는 닉네임과 이 코드가 필요해요. 사용하면 새 코드가 발급돼요.
          </p>
          <code className="block select-all break-all rounded-lg bg-surface p-3">{issued}</code>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() =>
                navigator.clipboard.writeText(issued).then(
                  () => toast("복사했어요"),
                  () => toast("코드를 길게 눌러 복사해 주세요."),
                )
              }
            >
              코드 복사
            </Button>
            <Button size="sm" variant="ghost" onClick={() => issue("")}>
              보관했어요
            </Button>
          </div>
        </section>
      )}
      {room.confirmed_date ? (
        <section className="space-y-3 rounded-card bg-navy p-5 text-white">
          <p>모임이 확정됐어요</p>
          <h2 className="text-title2">
            {whenLabel(room, room.confirmed_date, room.confirmed_start!)}
          </h2>
          <p className="text-sm">이번 게스트 일정은 개인 캘린더나 기록에 자동 저장되지 않아요. 가입하면 다음 모임부터 기록을 모을 수 있어요.</p>
          <Link href="/login?mode=signup" className="inline-block rounded-full bg-lime px-4 py-2 font-bold text-ink">
            회원가입하기
          </Link>
        </section>
      ) : !mine.submitted_at ? (
        <section className="mx-auto w-full max-w-lg space-y-4 pb-10">
          <h2 className="text-title2">{dateOnly ? "어느 날이 되나요?" : "언제 시작할 수 있나요?"}</h2>
          <p className="text-sm text-sub">{dateOnly ? "되는 날을 모두 골라 주세요. 요일을 누르면 한꺼번에 골라져요." : "가능한 시작 시간을 고른 뒤 날짜별로 수정할 수 있어요."}</p>
          {dateOnly ? <DayPicker room={room} value={days} onChange={setDays} /> : <RoutineEditor state={choice} />}
          {!dateOnly && !choice.empty && !slots.length && <p className="text-sm text-danger-text">모임 기간에 해당하는 요일을 선택해 주세요.</p>}
          <Button block disabled={!slots.length} loading={busy} onClick={() => run("save", { slots })}>
            {!dateOnly ? "내 가능 시간 제출" : days.length ? `${days.length}일 제출` : "되는 날을 골라 주세요"}
          </Button>
        </section>
      ) : editing && dateOnly ? (
        <RoomDates {...pane} onDone={() => changeMode(false)} />
      ) : editing ? (
        <RoomInput {...pane} onDone={() => changeMode(false)} />
      ) : (
        <RoomStatus {...pane} onEdit={() => changeMode(true)} />
      )}
      <Modal
        open={leaving}
        onClose={() => leave(false)}
        title="모임에서 나갈까요?"
        description="게스트 응답과 코드가 삭제돼요."
        actions={[
          {
            label: "나가기",
            danger: true,
            onClick: () => {
              leave(false);
              void run("leave");
            },
          },
        ]}
      />
    </div>
  );
}
