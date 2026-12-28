"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Button from "@/components/common/Button";
import Modal from "@/components/common/Modal";
import MoreMenu from "@/components/common/MoreMenu";
import Segmented from "@/components/common/Segmented";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import TermsViewer from "@/components/signup/TermsViewer";
import RoomFlow from "@/components/room/RoomFlow";
import { Note } from "@/components/room/RoomParts";
import { usePage } from "@/components/room/usePage";
import type { AvailRow } from "@/lib/room";
import type { RoomWithMembers } from "@/lib/rooms";
import { reportFail } from "@/lib/report";
import { slotRows } from "@/lib/roomGuests";
import type { Recheck, RoomInfo } from "@/lib/roomCare";

type View = { me: string; room: RoomWithMembers; avail: AvailRow[]; recovery?: string; asks: Pick<Recheck, "id" | "date" | "start_min" | "playtime_min" | "status">[]; info: RoomInfo | null };
const errors: Record<string, string> = {
  nickname: "한글, 영문, 숫자, 공백, -와 _로 1~16자 닉네임을 적어 주세요.",
  duplicate: "이 방에서 이미 쓰는 닉네임이에요.",
  closed: "지금은 새 게스트를 받지 않아요.",
  invalid: "닉네임과 일회용 코드를 확인해 주세요.",
  confirmed: "이미 확정된 모임이에요. 새로고침해 주세요.",
  gone: "삭제되었거나 끝난 모임이에요.",
  slots: "시간 범위를 다시 확인해 주세요.",
  asked: "이미 끝났거나 답할 시간이 지난 요청이에요.",
};

/** 이 기기에서 게스트 안내를 봤는지. 게스트는 계정이 없어 기기에만 남김 */
const GUIDE_KEY = "moa:guest-guide";

export default function GuestRoom({ code, privacy, canJoin, canReturn, onBack }: { code: string; /** 처리방침 본문 */ privacy: string; canJoin: boolean; canReturn: boolean; onBack: () => void }) {
  const [view, setView] = useState<View | null>(null);
  const [resume, setResume] = useState(!canJoin);
  const [name, setName] = useState("");
  const [recovery, setRecovery] = useState("");
  const [issued, issue] = useState("");
  const [busy, wait] = useState(canReturn);
  const [message, say] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [policy, showPolicy] = useState(false);
  const closePolicy = useCallback(() => showPolicy(false), []);
  const [guided, setGuided] = useState(() => typeof window !== "undefined" && !!localStorage.getItem(GUIDE_KEY));
  const nav = usePage();
  const editing = nav.page === "edit";
  const toast = useToast();
  const serial = useRef(0);
  const request = useCallback(
    async (action: string, fields: Record<string, unknown> = {}) => {
      const ticket = ++serial.current;
      let res: Response;
      let data;
      try {
        res = await fetch("/api/guest", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code, action, ...fields }),
        });
        data = await res.json();
      } catch (e) {
        reportFail("guest", action === "read" ? "load" : "respond", e);
        throw new Error("연결하지 못했어요. 다시 시도해 주세요.");
      }
      if (action === "read") {
        if (ticket !== serial.current) return;
      } else serial.current++; // 저장 결과는 늘 확인하고, 그 전에 시작한 새로 고침은 버림
      if (!res.ok) {
        if (action === "read" && ["invalid", "gone"].includes(data.error)) {
          setView(null);
          issue("");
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
        <h1 className="text-title1">게스트로 참여하기</h1>
        {canJoin && canReturn && (
          <Segmented
            label="게스트"
            value={resume ? "back" : "new"}
            options={[
              { v: "new", label: "처음이에요" },
              { v: "back", label: "다시 들어왔어요" },
            ]}
            onChange={(v) => {
              setResume(v === "back");
              say("");
            }}
          />
        )}
        {resume && <p className="text-sm leading-normal text-sub">같은 기기라면 링크만 열어도 바로 이어져요. 다른 기기라면 닉네임과 코드를 넣어 주세요. 코드를 쓰면 이전 기기에서는 로그아웃돼요.</p>}
        <TextField label="닉네임" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} required />
        {resume ? (
          <TextField label="다시 들어오는 코드" type="password" autoComplete="one-time-code" value={recovery} onChange={(e) => setRecovery(e.target.value)} required />
        ) : (
          <div>
            <p className="text-sm leading-normal text-sub">이 모임에서만 쓰는 이름이에요. 이미 있는 이름은 쓸 수 없어요. 멤버에게는 닉네임과 낸 시간만 보이고, 방을 지우면 함께 지워져요.</p>
            <button type="button" onClick={() => showPolicy(true)} className="h-11 text-[13px] font-semibold text-sub underline">
              개인정보 처리방침 보기
            </button>
          </div>
        )}
        {error}
        <Button type="submit" size="lg" block loading={busy} disabled={!name.trim() || (resume && !recovery.trim())}>
          {resume ? "내 응답 이어서 보기" : "참여하기"}
        </Button>
        <Button type="button" variant="ghost" onClick={onBack}>
          초대로 돌아가기
        </Button>
        {policy && <TermsViewer title="개인정보 처리방침" source={privacy} onClose={closePolicy} />}
      </form>
    );
  const { room, me, avail } = view;
  const mine = room.room_members.find((m) => m.user_id === me)!;
  const copyCode = () =>
    navigator.clipboard.writeText(issued).then(
      () => toast("코드를 복사했어요"),
      () => toast("코드를 길게 눌러 복사해 주세요."),
    );
  // 코드를 받은 직후에는 보관부터
  if (issued)
    return (
      <div className="flex flex-col gap-3.5 md:rounded-card md:bg-surface md:p-6">
        <div className="pt-2 text-center">
          <h1 className="break-words text-title2">{mine.profiles.nickname}님, 이 코드를 보관해 주세요</h1>
          <p className="mt-1.5 text-sm leading-normal text-sub">같은 기기에서는 링크만 열어도 이어져요. 다른 기기에서 들어올 때는 이 코드가 필요하고, 한 번 쓰면 새 코드가 나와요.</p>
        </div>
        <code className="block select-all break-all rounded-xl bg-surface p-4 text-center text-body font-bold shadow-[0_0_0_1px_var(--color-line)]">{issued}</code>
        <Button size="lg" block variant="soft" onClick={copyCode}>
          코드 복사하기
        </Button>
        <Button
          size="lg"
          block
          onClick={() => {
            issue("");
            if (guided && !mine.submitted_at && !room.confirmed_date) nav.go("edit"); // 처음이면 모임방 안내부터
          }}
        >
          {!guided || mine.submitted_at || room.confirmed_date ? "모임방으로 가기" : "되는 날 고르기"}
        </Button>
      </div>
    );
  return (
    <div data-guest-room className="flex min-w-0 flex-1 flex-col">
      <RoomFlow
        data={{
          room, avail, busy: [], myEvents: [], myDayOffs: [], myDays: [], myApply: false, requests: [],
          rechecks: view.asks.map((a) => ({ ...a, user_id: null, guest_id: me, created_at: "" })),
          info: view.info,
          episodes: [],
          inCalendar: false,
        }}
        me={me}
        nav={nav}
        reload={() => request("read").then(() => undefined)}
        guestSave={(m) => request("save", { slots: slotRows(m) }).then(() => undefined)}
        onGuideDone={
          guided || room.confirmed_date || room.ended_at
            ? undefined
            : () => {
                localStorage.setItem(GUIDE_KEY, "1");
                setGuided(true);
              }
        }
        guestAnswer={(id, answer) => request("answer", { id, answer }).then(() => undefined)}
        right={
          <GuestMenu onRefresh={() => void run("read")} onAsk={setAsk} />
        }
        top={
          <>
            <Note>
              <b>{mine.profiles.nickname}</b>님은 게스트로 참여 중이에요. 알림은 가지 않으니 확정됐는지는 이 링크에서 확인해 주세요.
            </Note>
            {error}
          </>
        }
      />
      <Modal
        open={ask === "leave"}
        onClose={() => setAsk(null)}
        title="모임에서 나갈까요?"
        description="내 응답과 코드가 지워져요."
        actions={[{ label: "나가기", danger: true, onClick: () => { setAsk(null); void run("leave"); } }]}
      />
      <Modal
        open={ask === "forget"}
        onClose={() => setAsk(null)}
        title="이 기기에서 로그아웃할까요?"
        description="다시 들어오려면 닉네임과 보관해 둔 코드가 필요해요. 응답은 그대로 남아요."
        actions={[{ label: "로그아웃", onClick: () => { setAsk(null); void run("forget"); } }]}
      />
      <Modal
        open={ask === "rotate"}
        onClose={() => setAsk(null)}
        title="코드를 새로 받을까요?"
        description="전에 받은 코드는 더 쓸 수 없어요."
        actions={[{ label: "새 코드 받기", onClick: () => { setAsk(null); void run("rotate"); } }]}
      />
    </div>
  );
}

type Ask = "leave" | "forget" | "rotate";
function GuestMenu({ onRefresh, onAsk }: { onRefresh: () => void; onAsk: (a: Ask) => void }) {
  return (
    <MoreMenu
      plain
      label="게스트 메뉴"
      items={[
        { label: "새로고침", onSelect: onRefresh },
        { label: "다시 들어오는 코드 새로 받기", onSelect: () => onAsk("rotate") },
        { label: "이 기기에서 로그아웃", onSelect: () => onAsk("forget") },
        { label: "모임 나가기", onSelect: () => onAsk("leave"), danger: true },
      ]}
    />
  );
}
