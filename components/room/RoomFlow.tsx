"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Avatar from "@/components/common/Avatar";
import Button from "@/components/common/Button";
import Guide from "@/components/common/Guide";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import HelpButton from "@/components/help/HelpButton";
import TopBar from "@/components/layout/TopBar";
import { hasHome, MODE_NAME, STATUS_NAME } from "@/lib/avail";
import { askResponse, confirmRoom, isConflict, linkRoomHome, saveRoomResponse, setHomeDays, undoChange, undoLink } from "@/lib/availApi";
import { errorText } from "@/lib/data";
import { askedId, hasInfo, isExpired, isOpen, recheckDue, recheckWhen, type Recheck } from "@/lib/roomCare";
import { inviteUrl, isDateOnly, memberName, peopleText, playLabel } from "@/lib/room";
import { reportFail, type Work } from "@/lib/report";
import { countDays, dayView, draftItems, guestMap, homeDiff, roomSpan, type Draft } from "@/lib/roomDays";
import { rpc } from "@/lib/supabase/client";
import { dateLabel, shortDate, today, type DateStr } from "@/lib/time";
import type { SlotMap } from "@/lib/schedule";
import { useIsPC } from "@/lib/useMedia";
import Alternatives from "./Alternatives";
import ConfirmSheet from "./ConfirmSheet";
import { dayNames, forgetDays, rememberDays, restoreDays, unaskedDays } from "./dayMap";
import DirectConfirm from "./DirectConfirm";
import FirstCard, { firstKind } from "./FirstCard";
import HomeAsk from "./HomeAsk";
import { CONFIRM_LABEL, hostSteps, memberSteps } from "./guideSteps";
import MembersSheet from "./MembersSheet";
import ResponseEditor from "./ResponseEditor";
import { baseText, DayAction, DayInfo, DayRow, Recs, RoomCalendar, ViewNote, ViewPill } from "./RoomBoard";
import { NextRoomSheet, SeriesCard } from "./NextRoom";
import { RecheckCard, RecheckList, RecheckSheet } from "./Recheck";
import RoomConfirmed, { type ConfirmedOver } from "./RoomConfirmed";
import { BottomBar, CARD, Line, Note, pendingOf, Tag } from "./RoomParts";
import RoomInfoCard, { RoomInfoSheet } from "./RoomInfoCard";
import RoomSettings, { ModeAsk } from "./RoomSettings";
import { NoticeSheet, ShareSheet } from "./ShareRoom";
import { useBoard, type View } from "./useBoard";
import { useHomeAvail } from "./useHomeAvail";
import type { PageNav } from "./usePage";
import { daysSource, type RoomData } from "./useRoomData";

type Props = {
  data: RoomData;
  me: string;
  nav: PageNav;
  reload: () => Promise<void>;
  /** 게스트: 응답을 칸 전체로 저장 */
  guestSave?: (map: SlotMap) => Promise<void>;
  /** 게스트: 재조율 요청에 답 */
  guestAnswer?: (id: string, answer: "yes" | "no" | "other") => Promise<void>;
  /** 게스트 화면의 ⋯ 메뉴와 안내 */
  right?: ReactNode;
  top?: ReactNode;
  /** 마지막 새로 고침이 실패해 예전 내용을 보여 주는 중 */
  stale?: boolean;
  /** 다른 창을 먼저 보여 주는 중이라 묻는 창을 미룸 */
  hold?: boolean;
  onInvite?: () => void;
  onMember?: (id: string) => void;
  onKick?: (id: string, name: string) => void;
  onTransfer?: () => void;
  onLeave?: () => void;
  onDelete?: () => void;
  /** 처음 한 번 안내(방장용 · 참여자용)를 보여 줄 때만 넘김. 끝내거나 건너뛰면 부름 */
  onGuideDone?: () => void;
};

/**
 * 모임방 상세. 회원과 게스트가 같이 씀.
 * 모바일은 상세 → 달력 보기 / 날짜 상세(시트) / 내 응답 수정, PC는 왼쪽 달력 · 오른쪽 추천 · 아래 고른 날.
 */
export default function RoomFlow({ data, me, nav, reload, guestSave, guestAnswer, right, top, stale, hold, onInvite, onMember, onKick, onTransfer, onLeave, onDelete, onGuideDone }: Props) {
  const { room } = data;
  const toast = useToast();
  const pc = useIsPC();
  const guest = !!guestSave;
  const isHost = room.host_id === me;
  const ended = !!room.ended_at;
  const confirmed = !!room.confirmed_date;
  const talking = !confirmed && !ended;
  const mine = room.room_members.find((m) => m.user_id === me)!;
  const linked = !!mine.linked_at;

  const [view, setView] = useState<View | null>(null);
  const b = useBoard(data, view);
  const { home, failed, reload: reloadHome } = useHomeAvail(!guest && talking);
  const src = useMemo(() => daysSource(data, me, home), [data, me, home]);
  const span = useMemo(() => roomSpan(room), [room]);

  const [picked, setPicked] = useState<DateStr | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [over, setOver] = useState<"day" | "members" | "confirm" | "alts" | "direct" | "move" | "recheck" | "info" | "next" | "share" | "notice" | null>(null);
  /** 물어볼 시각의 처음 값 */
  const [askAt, setAskAt] = useState<number | null>(null);
  /** [다른 시간 고르기]로 응답을 고치는 중인 재조율 요청 */
  const [replying, setReplying] = useState<string | null>(null);
  const [done, setDone] = useState<ConfirmedOver>(null);
  const [ask, setAsk] = useState<"link" | "mode" | null>(null);
  /** [이 날짜 불가]를 홈에도 넣을지 묻는 날 */
  const [offAsk, setOffAsk] = useState<DateStr | null>(null);
  const [busy, setBusy] = useState(false);
  /** 고치기 시작할 때의 응답 번호. 저장할 때 다르면 다른 기기에서 먼저 바꾼 것 */
  const [rev, setRev] = useState(0);
  const [conflict, setConflict] = useState(false);
  const closeEdit = useRef<() => void>(() => {});
  const bindClose = useCallback((fn: () => void) => {
    closeEdit.current = fn;
  }, []);
  const [later, setLater] = useState(false);

  const day = picked && span.includes(picked) ? picked : (b.calc.candidates[0]?.date ?? span[0] ?? null);
  const pick = (d: DateStr) => {
    setPicked(d);
    setStart(null);
  };
  const first = talking && !mine.submitted_at ? firstKind(src) : null;
  const pending = pendingOf(room.room_members, me);
  const joined = room.room_members.length;
  const total = b.day.total;
  const hostName = memberName(room.room_members.find((m) => m.user_id === room.host_id)?.profiles);
  const countText = peopleText(joined, b.day.n, total);

  /** 게스트 오류는 GuestRoom과 서버가 이미 남김 */
  const report = (work: Work, e: unknown) => {
    if (!guest) reportFail("room", work, e);
  };
  const act = async (fn: () => Promise<void>, fallback = "처리하지 못했어요. 다시 시도해주세요.", work: Work = "settings") => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      report(work, e);
      toast(errorText(e, fallback));
    } finally {
      setBusy(false);
    }
  };
  const undo = (fn: () => Promise<unknown>) => ({
    label: "되돌리기",
    onClick: async () => {
      try {
        await fn();
      } catch (e) {
        report("respond", e);
        toast(errorText(e, "되돌리지 못했어요. 다시 시도해주세요."));
      }
      await reload();
    },
  });

  /** 저장: 바꾼 날만. 처음이면 제출까지. toHome은 홈 모임 가능일에도 넣을 변경 */
  const store = async (draft: Draft, useRev: number, message: string, toHome: Draft = {}) => {
    const wasFirst = !mine.submitted_at;
    if (guestSave) {
      const before = guestMap(src, {});
      const next = guestMap(src, draft);
      if (!next.bits.some(Boolean) && wasFirst) throw new Error("되는 날을 하나 이상 골라 주세요");
      await guestSave(next);
      toast(message, wasFirst ? undefined : undo(() => guestSave(before)));
      return;
    }
    const remember = isDateOnly(room) ? rememberDays(data, me, draft) : () => forgetDays(room.id, me, Object.keys(draft));
    const r = await saveRoomResponse(room.id, draftItems(draft), useRev);
    remember();
    // 이 방을 먼저 저장하고 홈을 바꿈. 되돌릴 때는 거꾸로
    const ids = r.change ? [r.change] : [];
    let homeErr = false;
    const items = draftItems(toHome);
    try {
      for (const it of items) ids.unshift(await setHomeDays(it.days, src.mode, it.kind, it.start === undefined || it.end === undefined ? null : { start: it.start, end: it.end }, it.keep));
    } catch (e) {
      reportFail("avail", "save", e);
      homeErr = true;
    }
    if (items.length) void reloadHome();
    await reload();
    toast(homeErr ? "이 모임에는 저장했지만 홈에는 반영하지 못했어요. 홈에서 다시 바꿔 주세요." : items.length ? "이 모임과 홈 가능일에 저장했어요" : message, ids.length ? undo(async () => {
      for (const id of ids) await undoChange(id);
      if (items.length) await reloadHome();
    }) : undefined);
  };
  const openEdit = () => {
    setReplying(null);
    setRev(mine.response_rev ?? 0);
    setConflict(false);
    setOver(null);
    nav.go("edit");
  };
  const saveEdit = async (draft: Draft, toHome: Draft) => {
    try {
      await store(draft, conflict ? (mine.response_rev ?? 0) : rev, mine.submitted_at ? "내 응답을 저장했어요" : "응답을 제출했어요", toHome);
      // 응답은 저장됐으니, 답을 못 보내도 저장은 그대로 두고 요청 카드가 남음
      if (replying) await answer(replying, "other").catch((e) => report("respond", e));
      nav.back();
    } catch (e) {
      if (isConflict(e)) {
        await reload();
        setConflict(true);
        window.scrollTo(0, 0);
      } else {
        report("respond", e);
        toast(errorText(e, "저장하지 못했어요. 다시 시도해주세요."));
      }
    }
  };
  const submitHome = () => act(() => store({}, mine.response_rev ?? 0, "응답을 제출했어요"), "제출하지 못했어요. 다시 시도해주세요.", "respond");
  const offDay = (d: DateStr, home: boolean | null = null) => {
    const draft: Draft = { [d]: { kind: "off", time: null, keep: [] } };
    if (home === null && Object.keys(homeDiff(src, draft)).length) return setOffAsk(d);
    setOffAsk(null);
    void act(async () => {
      await store(draft, mine.response_rev ?? 0, `${dateLabel(d)}을 불가능으로 바꿨어요`, home ? draft : {});
      // 시트 뒤에 가려지지 않게 닫고 [되돌리기]를 보여 줌
      setOver(null);
    }, "바꾸지 못했어요. 다시 시도해주세요.", "respond");
  };
  // ── 재조율 요청
  const mineAsks = talking ? data.rechecks.filter((r) => askedId(r) === me) : [];
  const received = mineAsks.filter((r) => isOpen(r));
  /** 답하지 못한 채 막 지난 요청. 알림을 보고 들어온 사람이 헷갈리지 않게 그날만 알려 줌 */
  const missed = mineAsks.filter((r) => isExpired(r) && r.date >= today());
  // 화면을 열어 둔 채 시간이 지나면 그때 다시 그려 답하기 버튼을 없앰
  const [tick, setTick] = useState(0);
  const nextDue = talking ? Math.min(...data.rechecks.filter((r) => isOpen(r)).map(recheckDue)) : Infinity;
  useEffect(() => {
    if (nextDue === Infinity) return;
    // 폰이 잠들면 타이머가 밀리니 길어도 1분마다 다시 봄
    const t = setTimeout(() => setTick((n) => n + 1), Math.min(6e4, Math.max(0, nextDue - Date.now()) + 500));
    return () => clearTimeout(t);
  }, [nextDue, tick]);
  const answer = async (id: string, a: "yes" | "no" | "other") => {
    if (guestAnswer) return guestAnswer(id, a);
    await rpc("answer_recheck", { p_id: id, p_answer: a });
    await reload();
  };
  const reply = (r: Recheck, a: "yes" | "no") =>
    act(async () => {
      try {
        await answer(r.id, a);
        toast(a === "yes" ? `${recheckWhen(r)}에 된다고 답했어요` : "어렵다고 답했어요. 내 응답은 그대로예요");
      } catch (e) {
        await reload();
        throw e;
      }
    }, "답을 보내지 못했어요. 다시 시도해주세요.", "respond");
  const sendAsk = async (at: number, who: string[]) => {
    if (!day) return;
    try {
      const n = await rpc<number>("send_recheck", { p_room: room.id, p_date: day, p_start: at, p_who: who });
      setOver(null);
      await reload();
      toast(n ? `${n}명에게 물어봤어요${n < who.length ? ". 나머지는 오늘 더 물을 수 없어요" : ""}` : "이미 물어봤거나 오늘은 더 물을 수 없어요");
    } catch (e) {
      report("send", e);
      toast(errorText(e, "요청을 보내지 못했어요. 다시 시도해주세요."));
    }
  };
  const askReply = () =>
    act(async () => {
      const n = await askResponse(room.id);
      setOver(null);
      await reload();
      toast(n ? `${n}명에게 응답 요청을 보냈어요` : "오늘은 이미 요청을 보냈어요");
    }, "요청을 보내지 못했어요. 다시 시도해주세요.");
  const copy = () =>
    navigator.clipboard.writeText(inviteUrl(room.invite_code)).then(
      () => toast("초대 링크를 복사했어요"),
      () => toast("복사하지 못했어요. 멤버 초대에서 링크를 길게 눌러 복사해 주세요."),
    );
  /** 확정된 채로 날짜·시간만 바꿈 */
  const move = async (date: DateStr, at: number | null) => {
    try {
      await rpc("change_confirmed", { p_room: room.id, p_date: date, p_start: at });
      setOver(null);
      await reload();
      toast("일정을 바꿨어요. 참여한 회원의 캘린더도 바뀌었어요");
    } catch (e) {
      reportFail("room", "confirm", e);
      toast(errorText(e, "바꾸지 못했어요. 다시 시도해주세요."));
    }
  };
  /** 연속으로 눌러도 한 번만 보냄 (창을 닫았다 다시 열어도) */
  const confirming = useRef(false);
  const confirm = async (at: number | null, date = day, direct = false) => {
    if (!date || confirming.current) return;
    confirming.current = true;
    try {
      await confirmRoom(room.id, date, at, direct);
      setOver(null);
      await reload();
      toast("일정을 확정했어요. 참여한 회원의 캘린더에 넣었어요");
    } catch (e) {
      reportFail("room", "confirm", e);
      toast(errorText(e, "확정하지 못했어요. 다시 시도해주세요."));
      await reload();
    } finally {
      confirming.current = false;
    }
  };

  // 날짜만 맞출 때 일정을 포함해 되는 날로 바꿨으면, 시간까지 볼 때 유지할지 한 번 물음
  const unasked = guest || !talking || b.view === "date" || later || busy || nav.page === "edit" ? [] : unaskedDays(data, me);

  // ── 내 응답 요약
  const mineView = (d: DateStr) => dayView(src, {}, d);
  const n = countDays(mineView, span);
  const own = guest ? 0 : span.filter((d) => mineView(d).own).length;
  /** 직접 고른 날만 있는 응답이 아니라, 예전에 통째로 낸 응답 */
  const legacy = !guest && !!mine.submitted_at && !linked && span.some((d) => !mineView(d).own && mineView(d).free.length > 0);
  const sum = (c: typeof n) => [`가능 ${c.ok}일`, c.part ? `일부 가능 ${c.part}일` : "", c.unset ? `${STATUS_NAME.unset} ${c.unset}일` : ""].filter(Boolean).join(" · ");
  const ownText = [guest ? "이 모임에서 직접 고른 응답이에요" : legacy ? "예전에 낸 응답 그대로예요" : !linked ? "이 모임에서만 쓰는 응답이에요" : own ? "" : "홈 가능일과 같아요", own ? `직접 고친 날 ${own}일` : ""].filter(Boolean).join(" · ");
  const canLink = !!home && !!span[0] && hasHome(home, src.mode, span[0], room.range_end);
  const after = ask === "link" ? countDays((d) => (mineView(d).own ? mineView(d) : dayView({ ...src, submitted: false }, {}, d)), span) : n;

  // ── 상황별 주요 행동 하나
  const full = b.calc.candidates.filter((c) => c.status === "all");
  const main: { label: string; onClick: () => void; busy?: boolean } | null = ended
    ? null
    : confirmed
      ? isHost
        ? data.requests.length
          ? { label: "변경 요청 확인", onClick: () => setDone("change") }
          : { label: "일정 관리", onClick: () => setDone("manage") }
        : guest
          ? null
          : { label: data.requests.some((r) => r.user_id === me) ? "변경 요청 다시 보내기" : "변경 요청", onClick: () => setDone("send") }
      : first
        ? guest
          ? { label: "되는 날 고르기", onClick: openEdit }
          : first === "direct" || !home
            ? null
            : { label: "응답 제출", onClick: () => void submitHome(), busy }
        : !isHost
          ? { label: "내 응답 수정", onClick: openEdit }
          : joined < Math.max(2, total)
            ? { label: "멤버 초대", onClick: () => onInvite?.() }
            : pending.list.length
              ? pending.fresh.length
                ? { label: "미응답자에게 응답 요청", onClick: () => void askReply(), busy }
                : { label: "응답 현황 보기", onClick: () => setOver("members") }
              : b.calc.candidates.length
                ? {
                    label: CONFIRM_LABEL,
                    onClick: () => {
                      const to = (full[0] ?? b.calc.candidates[0]).date;
                      if (!pc) {
                        pick(to);
                        return setOver("day");
                      }
                      if (!full.some((c) => c.date === day)) pick(to);
                      setOver("confirm");
                    },
                  }
                : { label: "조건을 바꾸면 되는지 보기", onClick: () => setOver("alts") };

  const info = `${room.name === room.game ? "" : `${room.game} · `}${playLabel(room)} · ${shortDate(room.range_start).split(" ")[0]}~${shortDate(room.range_end).split(" ")[0]}`;
  const tags = (
    <div className="flex flex-wrap gap-1.5">
      <span data-guide={room.meet_mode ? "mode" : undefined} className="inline-flex">
        <Tag tone={room.meet_mode ? "sky" : "line"}>{room.meet_mode ? MODE_NAME[room.meet_mode] : "진행 방식 미정"}</Tag>
      </span>
      <span data-guide="state" className="inline-flex">
        <Tag tone={confirmed && !ended ? "navy" : ended ? "gray" : "sky"}>{ended ? "지난 모임" : confirmed ? "일정 확정" : "일정 조율 중"}</Tag>
      </span>
      {talking && <Tag tone="fill">{isDateOnly(room) ? "날짜만" : "날짜와 시간"}</Tag>}
    </div>
  );
  const people = (
    <Line
      label="응답 현황 보기"
      title={confirmed ? `참여 ${joined}명` : countText}
      sub={
        <span className="mt-1 flex items-center gap-2">
          <span className="flex shrink-0 pl-1.5">
            {room.room_members.slice(0, 5).map((m) => (
              <span key={m.user_id} className={`-ml-1.5 rounded-full shadow-[0_0_0_2px_var(--color-surface)] ${m.submitted_at ? "" : "bg-surface"}`}>
                <Avatar profile={m.profiles} size={24} tone={m.submitted_at ? "sky" : "fill"} />
              </span>
            ))}
          </span>
          {!confirmed && <span className="min-w-0">{joined < Math.max(2, total) ? `${Math.max(2, total) - joined}명이 더 들어올 수 있어요` : pending.text}</span>}
        </span>
      }
      onClick={() => setOver("members")}
    />
  );

  const cards = (
    <>
      {top}
      {stale && (
        <div role="status" className="flex items-center gap-2 rounded-xl bg-keep-light py-0.5 pl-3.5 pr-1 text-[13px]">
          <span className="min-w-0 flex-1">최신 내용을 불러오지 못했어요. 지금 보이는 내용이 달라졌을 수 있어요.</span>
          <button type="button" onClick={() => void reload()} className="h-11 shrink-0 px-2.5 font-bold text-navy">
            다시 시도
          </button>
        </div>
      )}
      {received.map((r) => (
        <RecheckCard
          key={r.id}
          r={r}
          hostName={hostName}
          events={data.myEvents}
          busy={busy}
          onAnswer={(a) => void reply(r, a)}
          onOther={() => {
            pick(r.date);
            openEdit();
            setReplying(r.id);
          }}
        />
      ))}
      {missed.length > 0 && <Note>{missed.map(recheckWhen).join(", ")}에 되는지 물은 요청은 답할 시간이 지났어요. 내 응답은 그대로예요.</Note>}
      {first && (
        <div data-guide="answer">
          <FirstCard src={src} home={home} failed={failed} onRetry={reloadHome} onEdit={openEdit} />
        </div>
      )}
      {confirmed && (
        <RoomConfirmed data={data} me={me} guest={guest} ended={ended} people={people} over={done} setOver={setDone} reload={reload} onSettings={() => nav.go("set")} onInfo={isHost && !ended ? () => setOver("info") : undefined} onMove={() => setOver("move")} onNext={() => setOver("next")} />
      )}
    </>
  );
  /** 진행 방식을 아직 안 정한 예전 방: 방장에게만, 정하면 사라짐 */
  const modeCard = talking && isHost && !room.meet_mode && (
    <section data-guide="mode" className="flex flex-col gap-3 rounded-xl bg-lime px-4 py-3.5 md:flex-row md:items-center md:gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-body font-bold">방장님은 방을 온라인/오프라인 중 하나로 정해 주세요</p>
        <p className="mt-0.5 text-[13px] leading-normal text-sub">정해도 이미 낸 응답은 그대로예요.</p>
      </div>
      <Button variant="soft" onClick={() => setAsk("mode")}>
        진행 방식 정하기
      </Button>
    </section>
  );
  const status = !confirmed && (
    <>
      <section data-guide={first ? undefined : "answer"} className={`${CARD} px-3.5`}>
        {people}
        {!first && talking && (
          <Line
            title={
              <>
                <span className="block text-[13px] font-normal text-sub">내 응답</span>
                {sum(n)}
              </>
            }
            sub={ownText}
            aside={<span className="shrink-0 text-sm font-bold text-navy">수정</span>}
            label="내 응답 수정"
            onClick={openEdit}
          />
        )}
      </section>
      {talking && isHost && (
        <RecheckList
          b={b}
          list={data.rechecks}
          busy={busy}
          onDay={(d) => {
            pick(span.includes(d) ? d : (span[0] ?? d));
            if (!pc) setOver("day");
          }}
          onCancel={(r) =>
            void act(async () => {
              await rpc("cancel_recheck", { p_id: r.id }).finally(reload);
              toast("요청을 취소했어요");
            }, "취소하지 못했어요. 다시 시도해주세요.")
          }
        />
      )}
      {talking && !guest && mine.submitted_at && !linked && (
        <section className="rounded-xl bg-routine px-4 py-3.5">
          <p className="text-sm font-bold">{legacy ? "예전에 낸 응답을 그대로 쓰고 있어요" : "이 모임에서만 쓰는 응답이에요"}</p>
          <p className="mt-0.5 text-[13px] leading-normal text-sub">홈에서 가능일을 바꿔도 이 모임의 응답은 바뀌지 않아요.{legacy ? " 다시 입력하지 않아도 돼요." : ""}</p>
          {canLink && (
            <button type="button" onClick={() => setAsk("link")} className="h-11 text-sm font-bold text-navy">
              홈 가능일과 연결하기
            </button>
          )}
        </section>
      )}
    </>
  );
  /** 조율 중에도 적어 둔 안내와 회차를 보여 줌. 확정된 뒤에는 RoomConfirmed */
  const about = !confirmed && (hasInfo(data.info) || !!room.series_id) && (
    <>
      <RoomInfoCard info={data.info} onEdit={isHost && talking && hasInfo(data.info) ? () => setOver("info") : undefined} />
      {!guest && <SeriesCard room={room} episodes={data.episodes} />}
    </>
  );
  const recs = !confirmed && (
    <Recs
      b={b}
      isHost={isHost && talking}
      selected={pc ? day : null}
      onView={(v) => {
        setView(v);
        setStart(null);
        setLater(false);
      }}
      onDay={(d) => {
        pick(d);
        if (!pc) setOver("day");
      }}
      onAlts={() => setOver("alts")}
      onDirect={isHost && talking && joined > 1 ? () => setOver("direct") : undefined}
    />
  );
  const dayInfo = (title: boolean) =>
    day && (
      <DayInfo b={b} src={src} me={me} date={day} start={start} onStart={setStart} title={title} onOff={talking && !busy ? () => offDay(day) : undefined} onEdit={talking ? openEdit : undefined}
        onRecheck={
          isHost && talking
            ? (at) => {
                setAskAt(at);
                setOver("recheck");
              }
            : undefined
        }
      />
    );
  const dayAct = day && talking && <DayAction b={b} isHost={isHost} hostName={hostName} date={day} start={start} onConfirm={() => setOver("confirm")} />;

  const page = nav.page === "edit" && !talking ? "room" : nav.page;
  const wrap = "mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-4 md:px-6";

  return (
    <div className="flex flex-1 flex-col">
      {offAsk && <HomeAsk room={room} me={me} draft={{ [offAsk]: { kind: "off", time: null, keep: [] } }} onPick={(yes) => offDay(offAsk, yes)} onClose={() => setOffAsk(null)} />}
      {page === "edit" ? (
        <>
          <Bar title="내 응답 수정" onBack={() => closeEdit.current()} right={!guest && <HelpButton id="answer" stay />} />
          <div className={wrap}>
            {!guest && !home && !failed ? (
              <div className="h-64 animate-pulse rounded-card bg-fill" aria-label="불러오는 중" />
            ) : (
              <ResponseEditor
                key={me}
                src={src}
                linked={linked}
                first={!first ? null : first === "direct" ? "direct" : "home"}
                day={day}
                pc={pc}
                notice={conflict && <Note tone="keep">다른 기기에서 먼저 바꾼 응답을 불러왔어요. 여기서 바꾼 날은 그대로 있으니 확인하고 다시 저장해 주세요.</Note>}
                onSave={saveEdit}
                onEvent={() => void reload()}
                onClose={nav.back}
                setGuard={nav.setGuard}
                bindClose={bindClose}
              />
            )}
          </div>
        </>
      ) : page === "set" ? (
        <>
          <Bar title="모임 설정" onBack={nav.back} />
          <div className={wrap}>
            <RoomSettings room={room} me={me} isHost={isHost} countText={countText} reload={reload} onMembers={() => setOver("members")} onTransfer={() => onTransfer?.()} onLeave={() => onLeave?.()} onDelete={() => onDelete?.()} info={data.info} episodes={data.episodes} onInfo={() => setOver("info")} />
          </div>
        </>
      ) : page === "cal" && !pc && !confirmed ? (
        <>
          <Bar title="달력 보기" onBack={nav.back} />
          <div className={`${wrap} pb-6`}>
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 text-[13px] text-sub">{baseText(b)}</p>
              <ViewPill view={b.view} onView={setView} />
            </div>
            <ViewNote b={b} />
            <RoomCalendar b={b} selected={day} onSelect={pick} />
            {day && <DayRow b={b} date={day} onClick={() => setOver("day")} />}
          </div>
        </>
      ) : (
        <>
          <div className="mx-auto w-full max-w-6xl md:px-2">
            <TopBar
              backHref={guest ? undefined : "/rooms"}
              hideBack={guest}
              title={room.name}
              right={
                <span className="flex items-center gap-2">
                  {pc && !guest && !ended && (
                    <Button variant="ghost" onClick={() => setOver("share")}>
                      모임 공유
                    </Button>
                  )}
                  {pc && !guest && (
                    <Button variant="ghost" onClick={() => nav.go("set")}>
                      모임 설정
                    </Button>
                  )}
                  {pc && main && (
                    <Button data-guide="main" loading={main.busy} onClick={main.onClick}>
                      {main.label}
                    </Button>
                  )}
                  {!pc && !guest && (
                    <span className="flex">
                      {!ended && (
                        <button type="button" aria-label="모임 공유" onClick={() => setOver("share")} className="flex size-11 items-center justify-center">
                          <Icon name="share" size={22} />
                        </button>
                      )}
                      <button type="button" aria-label="모임 설정" onClick={() => nav.go("set")} className="flex size-11 items-center justify-center">
                        <Icon name="more" size={24} />
                      </button>
                    </span>
                  )}
                  {right}
                </span>
              }
            />
          </div>
          <div className={`${wrap} gap-4 pb-6`}>
            <div className="flex flex-wrap items-center gap-2 md:gap-2.5">
              <div className="flex-1 md:flex-none">{tags}</div>
              {talking && !guest && (
                <div className="-my-2.5 md:order-last">
                  <HelpButton id="answer" label="응답 도움말" />
                </div>
              )}
              <p className="w-full break-words text-sm text-sub md:w-auto">{info}</p>
            </div>
            {modeCard}
            {confirmed ? (
              <div className="flex w-full flex-col gap-4">{cards}</div>
            ) : pc ? (
              <>
                <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] items-start gap-5">
                  <section aria-label="모임 달력" className={`${CARD} rounded-card px-[18px] pb-[18px] pt-3.5`}>
                    <RoomCalendar b={b} selected={day} onSelect={pick} />
                  </section>
                  <div className="flex min-w-0 flex-col gap-3">
                    {cards}
                    {recs}
                    {status}
                    {about}
                  </div>
                </div>
                {day && (
                  <section aria-label="고른 날짜" className={`${CARD} flex flex-col gap-3.5 rounded-card p-5`}>
                    {dayInfo(true)}
                    {dayAct}
                  </section>
                )}
              </>
            ) : (
              <>
                {cards}
                {status}
                {recs}
                <Button size="lg" block variant="soft" onClick={() => nav.go("cal")}>
                  달력 보기
                </Button>
                {about}
              </>
            )}
          </div>
          {!pc && main && (
            <BottomBar>
              <Button data-guide="main" size="lg" block loading={main.busy} onClick={main.onClick}>
                {main.label}
              </Button>
            </BottomBar>
          )}
        </>
      )}

      {onGuideDone && page === "room" && (
        <Guide
          name={isHost ? "방장 안내" : "모임방 안내"}
          steps={isHost ? hostSteps(room, main?.label ?? null) : memberSteps({ guest, submitted: !first })}
          doneLabel={guest && first ? "되는 날 고르기" : undefined}
          onDone={(finished) => {
            onGuideDone();
            if (finished && guest && first) openEdit();
          }}
        />
      )}

      {day && (
        <Sheet open={over === "day" && !pc} onClose={() => setOver(null)} title={dateLabel(day)} footer={dayAct || undefined}>
          {dayInfo(false)}
        </Sheet>
      )}
      {over === "members" && (
        <MembersSheet
          room={room}
          me={me}
          total={total}
          asking={busy}
          onAsk={isHost && talking ? () => void askReply() : undefined}
          onInvite={
            onInvite && !ended
              ? () => {
                  setOver(null);
                  onInvite();
                }
              : undefined
          }
          onMember={
            onMember &&
            ((id) => {
              setOver(null);
              onMember(id);
            })
          }
          onKick={isHost && !ended ? onKick : undefined}
          onClose={() => setOver(null)}
        />
      )}
      {over === "confirm" && day && talking && isHost && <ConfirmSheet key={day} b={b} date={day} start={start} onConfirm={(at) => confirm(at)} onClose={() => setOver(null)} />}
      {over === "direct" && talking && isHost && <DirectConfirm b={b} onConfirm={(d, at) => confirm(at, d, true)} onClose={() => setOver(null)} />}
      {over === "move" && confirmed && !ended && isHost && <DirectConfirm b={b} change onConfirm={move} onClose={() => setOver(null)} />}
      {over === "recheck" && day && talking && isHost && <RecheckSheet b={b} date={day} start={askAt} onSend={sendAsk} onClose={() => setOver(null)} />}
      {over === "info" && isHost && !ended && <RoomInfoSheet room={room} info={data.info} onClose={() => setOver(null)} onSaved={reload} />}
      {over === "next" && !guest && <NextRoomSheet room={room} me={me} info={data.info} episodes={data.episodes} onClose={() => setOver(null)} />}
      {over === "alts" && (
        <Alternatives
          b={b}
          me={me}
          onDay={(d) => {
            pick(d);
            setOver(pc ? null : "day");
          }}
          onSettings={() => {
            setOver(null);
            nav.go("set");
          }}
          onClose={() => setOver(null)}
        />
      )}
      {over === "share" && (
        <ShareSheet
          onCopy={() => {
            setOver(null);
            void copy();
          }}
          onNotice={() => setOver("notice")}
          onClose={() => setOver(null)}
        />
      )}
      {over === "notice" && <NoticeSheet room={room} info={data.info} onClose={() => setOver(null)} />}
      <ModeAsk
        open={ask === "mode"}
        onClose={() => setAsk(null)}
        onPick={(m) => {
          setAsk(null);
          void act(async () => {
            await rpc("set_room_mode", { p_room: room.id, p_mode: m });
            await reload();
            toast(`${MODE_NAME[m]}으로 정했어요. 모두의 응답은 그대로예요`);
          }, "정하지 못했어요. 다시 시도해주세요.");
        }}
      />
      <Modal
        open={ask === "link"}
        title="홈 가능일과 연결할까요?"
        description={
          <>
            지금 응답이 홈의 {MODE_NAME[src.mode]} 가능일로 바뀌고, 앞으로 홈에서 바꾸면 이 모임에도 반영돼요.{own ? ` 직접 고친 ${own}일은 그대로 남아요.` : ""}
            <span className="mt-2.5 block rounded-xl bg-surface px-3.5 py-2.5 text-sm text-ink">
              <span className="flex gap-3">
                <span className="w-14 shrink-0 text-sub">지금</span>
                <b className="font-semibold">{sum(n)}</b>
              </span>
              <span className="mt-1.5 flex gap-3">
                <span className="w-14 shrink-0 text-sub">연결 뒤</span>
                <b className="font-semibold">{sum(after)}</b>
              </span>
            </span>
            <span className="mt-2 block">연결한 뒤 바로 되돌릴 수 있어요.</span>
          </>
        }
        cancelLabel="지금 응답 유지"
        stack
        actions={[
          {
            label: "연결하기",
            onClick: () => {
              setAsk(null);
              void act(async () => {
                const id = await linkRoomHome(room.id);
                await reload();
                toast("홈 가능일과 연결했어요", undo(() => undoLink(id)));
              }, "연결하지 못했어요. 다시 시도해주세요.");
            },
          },
        ]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={unasked.length > 0 && !hold && !onGuideDone}
        title="바꾼 날을 그대로 유지할까요?"
        description={`${dayNames(unasked)}은 내 일정을 가능한 시간에 포함해서 되는 날로 바꿨어요. 유지하면 이 방에서는 고른 일정을 빼지 않고 계산해요.`}
        actions={[
          {
            label: "유지하기",
            onClick: () => {
              forgetDays(room.id, me, unasked);
              setLater(true);
              toast("바꾼 날을 그대로 유지해요");
            },
          },
          {
            label: "내 일정 반영하기",
            soft: true,
            onClick: () =>
              void act(async () => {
                await restoreDays(data, me, unasked);
                await reload();
                toast("내 일정을 다시 반영했어요");
              }, "저장하지 못했어요. 다시 시도해주세요."),
          },
        ]}
        cancelLabel="나중에"
        onClose={() => setLater(true)}
      />
    </div>
  );
}

/** 달력·응답 수정·설정 화면의 위쪽 바 */
function Bar({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl md:px-2">
      <TopBar title={title} onBack={onBack} right={right} />
    </div>
  );
}
