"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import { SkeletonRow } from "@/components/common/Skeleton";
import { useToast } from "@/components/common/Toast";
import TopBar from "@/components/layout/TopBar";
import { errorText } from "@/lib/data";
import type { IconName } from "@/lib/icons";
import { askPush } from "@/lib/push";
import { useSession } from "@/lib/session";
import { rpc, sb } from "@/lib/supabase/client";
import { recheckDue } from "@/lib/roomCare";
import { addDays, ago, DAY, endLabel, hhmm, shortDate, today, toDateStr, type DateStr } from "@/lib/time";

export type Noti = {
  id: number;
  type: string;
  room_id: string | null;
  actor_id: string | null;
  data: Record<string, unknown> & { room_id?: string; room_name?: string; actor_name?: string };
  read_at: string | null;
  result: string | null;
  created_at: string;
};

type Kind = "meeting" | "friend" | "room";
type Ask = { title: string; description?: string; label: string; danger?: boolean; run: () => Promise<void> };

const ROOM_TYPES = new Set(["room_invite", "confirmed", "all_submitted", "reminder", "change_request", "change_kept", "confirm_canceled", "submit_reminder", "deadline_member", "deadline_host", "member_left", "became_host", "offline_routine", "recheck_request", "recheck_answer", "room_info", "next_room"]);

/** 알림 종류별 아이콘 묶음 (모임 = 남색, 친구 = 연하늘, 방 소식·의견 답변 = 회색) */
function kindOf(type: string): Kind {
  if (type === "friend_request" || type === "record_request") return "friend";
  if (["member_left", "became_host", "deadline_member", "deadline_host", "confirm_canceled", "feedback_reply", "room_info"].includes(type)) return "room";
  return "meeting";
}

function iconOf(type: string): IconName {
  if (type === "record_request") return "record";
  if (type === "friend_request") return "friends";
  if (type === "confirmed" || type === "all_submitted" || type === "change_kept") return "check";
  if (type === "reminder" || type === "submit_reminder" || type === "offline_routine") return "bell";
  if (type === "became_host") return "crown";
  if (type === "recheck_request" || type === "recheck_answer") return "help";
  if (type === "room_info") return "info";
  if (type === "change_request" || type === "feedback_reply") return "pen";
  return "room";
}

const whenOf = (d: { date?: DateStr; start?: number; date_only?: boolean }) => (d.date ? `${shortDate(d.date)}${d.date_only || d.start === undefined ? "" : ` ${hhmm(d.start)}`}` : "그날");

function text(n: Noti): ReactNode {
  const room = <b>{n.data.room_name ?? "모임"}</b>;
  const actor = <b>{n.data.actor_name ?? "누군가"}</b>;
  const d = n.data as { date?: DateStr; start?: number; end?: number; candidates?: number; date_only?: boolean; reason?: string; pending?: string[]; changed?: boolean; answer?: "yes" | "other" | "no"; ready?: boolean };
  switch (n.type) {
    case "record_request":
      return <>{actor}님이 {n.data.kind==="compare" ? "작품 경험 비교를 요청했어요" : "플레이 기록을 보냈어요"}</>;
    case "room_invite":
      return <>{actor}님이 {room} 모임에 초대했어요</>;
    case "confirmed":
      return (
        <>
          {room} {d.changed ? "모임 일정이 바뀌었어요" : "모임이 확정됐어요"}{d.date && d.start !== undefined ? ` · ${shortDate(d.date)} ${hhmm(d.start)} ~ ${endLabel(d.end ?? d.start, { short: true })}` : d.date && d.date_only ? ` · ${shortDate(d.date)}` : ""}
        </>
      );
    case "all_submitted":
      return <>{room} 모임에 모두 모였어요. 후보가 나왔어요</>;
    case "reminder":
      if (d.date_only) return <>오늘 {room} 모임이 있어요</>;
      return <>{room} 모임이 30분 뒤에 시작해요{d.start !== undefined ? ` (${hhmm(d.start)})` : ""}</>;
    case "change_request":
      return (
        <>
          {actor}님이 {room} 모임 시간 변경을 요청했어요{d.reason ? <span className="block text-sub">&quot;{d.reason}&quot;</span> : null}
        </>
      );
    case "change_kept":
      return <>방장이 {room} 일정을 유지하기로 했어요</>;
    case "confirm_canceled":
      return <>{room} 모임 확정이 취소됐어요. 다시 일정을 맞춰요</>;
    case "submit_reminder":
      return <>{room} 모임에 아직 가능 시간을 제출하지 않았어요</>;
    case "deadline_member":
      return <>{room} 모임 협의 기간(2주)이 끝났어요. 방을 열어 후보를 확인해 주세요</>;
    case "deadline_host":
      return (
        <>
          {room} 모임을 만든 지 2주가 지났어요. 모임을 유지할까요?
          {d.pending?.length ? <span className="block text-sub">미응답 {d.pending.length}명: {d.pending.join(", ")}</span> : null}
        </>
      );
    case "recheck_request":
      return <>{actor}님이 {room} 모임이 {whenOf(d)}에 되는지 다시 물었어요</>;
    case "recheck_answer":
      return (
        <>
          {actor}님이 {room} 모임 {whenOf(d)}에 {d.answer === "yes" ? "된다고 했어요" : d.answer === "other" ? "대한 답으로 다른 시간을 냈어요" : "어렵다고 했어요"}
          {d.ready && <span className="block text-sub">이제 모두 되는 시간이에요. 확정할 수 있어요</span>}
        </>
      );
    case "room_info":
      return <>{room} 모임 안내가 바뀌었어요. 확인해 주세요</>;
    case "next_room":
      return <>{actor}님이 {room} 모임에 함께하자고 해요</>;
    case "offline_routine":
      return <>{room} 모임은 오프라인이에요. 평소 플레이 가능 시간을 등록해 주세요</>;
    case "member_left":
      return <>{actor}님이 {room} 모임방을 나갔어요</>;
    case "became_host":
      return <>{room} 모임방의 방장이 됐어요</>;
    case "friend_request":
      return <>{actor}님이 친구 요청을 보냈어요</>;
    case "feedback_reply":
      return <>보낸 의견에 답변이 왔어요</>;
    default:
      return <>새 알림이 있어요</>;
  }
}

/** 답하지 않은 채 시간이 지난 재조율 요청. 모임방 화면 · 서버와 같은 기준(한국 시간) */
function expired(n: Noti) {
  const d = n.data as { date?: DateStr; start?: number; date_only?: boolean };
  return n.type === "recheck_request" && !n.result && !!d.date && recheckDue({ date: d.date, start_min: d.start ?? 0, playtime_min: d.date_only ? DAY : 0 }) <= Date.now();
}

function groupOf(iso: string): string {
  const d = toDateStr(new Date(iso));
  const t = today();
  if (d === t) return "오늘";
  if (d === addDays(t, -1)) return "어제";
  if (d > addDays(t, -7)) return "이번 주";
  return "지난 알림";
}

/** N-01 알림창 */
export default function NotificationsView() {
  const router = useRouter();
  const toast = useToast();
  const { user, refreshCounts } = useSession();
  const [list, setList] = useState<Noti[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("granted");

  const load = useCallback(async () => {
    const { data, error } = await sb().from("notifications").select("*").order("created_at", { ascending: false }).limit(200);
    if (error) setFailed(true);
    else {
      setList(data as Noti[]);
      setFailed(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
      setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    }, 0);
    if (!user) return () => clearTimeout(t);
    const ch = sb()
      .channel(`noti-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` }, () => void load())
      .subscribe();
    return () => {
      clearTimeout(t);
      void sb().removeChannel(ch);
    };
  }, [load, user]);

  const patch = async (n: Noti, p: Partial<Pick<Noti, "read_at" | "result">>) => {
    setList((l) => l?.map((x) => (x.id === n.id ? { ...x, ...p } : x)) ?? l);
    await sb().from("notifications").update(p).eq("id", n.id);
    void refreshCounts();
  };
  const markRead = (n: Noti) => (n.read_at ? Promise.resolve() : patch(n, { read_at: new Date().toISOString() }));

  const readAll = async () => {
    if (!list) return;
    const now = new Date().toISOString();
    setList(list.map((n) => (n.read_at ? n : { ...n, read_at: now })));
    await sb().from("notifications").update({ read_at: now }).is("read_at", null).eq("user_id", user!.id);
    void refreshCounts();
  };

  const gone = (n: Noti) => ROOM_TYPES.has(n.type) && !n.room_id;

  const open = async (n: Noti) => {
    await markRead(n);
    if (n.type === "record_request") return router.push("/records?inbox=1");
    if (n.type === "friend_request") return router.push("/friends");
    if (n.type === "feedback_reply") return router.push("/feedback?tab=mine");
    if (gone(n)) return toast("없어진 모임이에요");
    if (n.type === "next_room" && typeof n.data.code === "string") return router.push(`/invite/${n.data.code}`);
    if (n.room_id) router.push(`/rooms/${n.room_id}`);
  };

  /** 버튼 처리: 서버 함수를 부르고 결과 한 줄을 남김 */
  const act = async (n: Noti, fn: () => Promise<unknown>, result: string, done?: string) => {
    try {
      await fn();
      await patch(n, { result, read_at: n.read_at ?? new Date().toISOString() });
      toast(done ?? result.split(" · ")[0]);
    } catch (e) {
      toast(errorText(e, "처리하지 못했어요. 다시 시도해주세요."));
      void load();
    }
  };

  const buttons = (n: Noti): ReactNode => {
    if (n.result || gone(n)) return null;
    const d = n.data as { friendship_id?: number; request_id?: number; is_host?: boolean };
    const room = n.room_id!;
    switch (n.type) {
      case "record_request":
        return <Button size="sm" onClick={()=>open(n)}>요청함 열기</Button>;
      case "friend_request":
        return (
          <>
            <Button size="sm" variant="ghost" onClick={() => act(n, () => rpc("respond_friend", { p_id: d.friendship_id, p_accept: false }), "거절했어요")}>
              거절
            </Button>
            <Button size="sm" onClick={() => act(n, () => rpc("respond_friend", { p_id: d.friendship_id, p_accept: true }), "수락했어요 · 이제 친구예요")}>
              수락
            </Button>
          </>
        );
      case "confirmed":
        return (
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setAsk({
                  title: "시간 변경을 요청할까요?",
                  description: "방장에게 알림이 가요. 사유는 모임방에서 적을 수 있어요.",
                  label: "변경 요청",
                  run: () => act(n, () => rpc("request_change", { p_room: room, p_reason: "" }), "변경을 요청했어요", "방장에게 변경 요청을 보냈어요"),
                })
              }
            >
              변경 요청
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                await sb().from("room_members").update({ confirm_seen_at: new Date().toISOString() }).eq("room_id", room).eq("user_id", user!.id);
                await act(n, async () => {}, "확인했어요");
              }}
            >
              확인
            </Button>
          </>
        );
      case "recheck_request":
        return (
          <Button size="sm" onClick={() => open(n)}>
            답하기
          </Button>
        );
      case "next_room":
        return (
          <Button size="sm" onClick={() => open(n)}>
            초대 보기
          </Button>
        );
      case "all_submitted":
        return (
          <Button size="sm" onClick={() => open(n)}>
            {d.is_host ? "후보 보고 확정하기" : "후보 보기"}
          </Button>
        );
      case "change_request":
        return (
          <>
            <Button size="sm" variant="ghost" onClick={() => act(n, () => rpc("resolve_change", { p_request: d.request_id, p_keep: true }), "그대로 두기로 했어요")}>
              그대로 두기
            </Button>
            <Button
              size="sm"
              onClick={() =>
                setAsk({
                  title: "다시 협의할까요?",
                  description: "확정이 취소되고 멤버 모두에게 확정 취소 알림이 가요.",
                  label: "다시 협의하기",
                  run: () => act(n, () => rpc("resolve_change", { p_request: d.request_id, p_keep: false }), "다시 협의하기로 했어요"),
                })
              }
            >
              다시 협의하기
            </Button>
          </>
        );
      case "deadline_host":
        return (
          <>
            <Button
              size="sm"
              variant="ghost"
              className="!text-danger-text"
              onClick={() =>
                setAsk({
                  title: `'${n.data.room_name ?? "모임"}' 모임방을 삭제할까요?`,
                  description: "멤버 모두에게서 방이 없어지고 되돌릴 수 없어요.",
                  label: "삭제",
                  danger: true,
                  run: async () => {
                    await act(n, async () => {
                      await sb().from("notifications").update({ result: "삭제했어요" }).eq("id", n.id);
                      await rpc("delete_room", { p_room: room });
                    }, "삭제했어요", "모임방을 삭제했어요");
                  },
                })
              }
            >
              삭제
            </Button>
            <Button size="sm" onClick={() => act(n, () => rpc("keep_room", { p_room: room }), "유지했어요 · 다시 묻지 않아요")}>
              유지
            </Button>
          </>
        );
      default:
        return null;
    }
  };

  const groups: { name: string; items: Noti[] }[] = [];
  for (const n of list ?? []) {
    const g = groupOf(n.created_at);
    const last = groups[groups.length - 1];
    if (last?.name === g) last.items.push(n);
    else groups.push({ name: g, items: [n] });
  }
  const hasUnread = list?.some((n) => !n.read_at);

  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-[640px] md:pt-4">
        <TopBar
          title="알림"
          backHref="/"
          right={
            list && list.length > 0 && hasUnread ? (
              <button type="button" onClick={readAll} className="h-11 px-2 text-sm font-semibold text-navy">
                모두 읽음
              </button>
            ) : undefined
          }
        />
      </div>
      <div className="mx-auto w-full max-w-[640px] flex-1 px-4 pb-10">
        {(perm === "default" || perm === "denied") && (
          <div className="mb-3 flex items-center gap-2 rounded-xl bg-lime px-4 py-2.5">
            <p className="flex-1 text-caption font-semibold">알림이 꺼져 있어 푸시를 받을 수 없어요. 여기에는 그대로 쌓여요.</p>
            {perm === "default" && (
              <Button size="sm" onClick={async () => setPerm(await askPush())}>
                켜기
              </Button>
            )}
          </div>
        )}
        {failed ? (
          <EmptyState title="알림을 불러오지 못했어요" description="인터넷 연결을 확인하고 다시 시도해 주세요" action={<Button variant="soft" onClick={load}>다시 시도</Button>} />
        ) : !list ? (
          <div className="flex flex-col gap-2 pt-2" aria-busy="true">
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </div>
        ) : list.length === 0 ? (
          <EmptyState
            title="새 알림이 없어요"
            description="모임이 확정되거나 친구 요청이 오면 여기에 모여요."
            action={
              <Link href="/me#notify" className="flex h-11 items-center rounded-lg bg-fill px-5 font-semibold">
                알림 설정
              </Link>
            }
          />
        ) : (
          <>
            {groups.map((g) => (
              <section key={g.name} aria-label={g.name} className="pb-2">
                <h2 className="px-1 pb-1.5 pt-3 text-caption font-bold text-sub">{g.name}</h2>
                <ul className="flex flex-col gap-1.5">
                  {g.items.map((n) => (
                    <NotiRow key={n.id} n={n} gone={gone(n)} onOpen={() => open(n)} buttons={buttons(n)} />
                  ))}
                </ul>
              </section>
            ))}
            <p className="pt-4 text-center text-caption font-normal text-sub">읽은 알림은 30일이 지나면 사라져요.</p>
          </>
        )}
      </div>
      <Modal
        open={!!ask}
        title={ask?.title ?? ""}
        description={ask?.description}
        actions={ask ? [{ label: ask.label, danger: ask.danger, onClick: () => { const a = ask; setAsk(null); void a.run(); } }] : []}
        onClose={() => setAsk(null)}
      />
    </div>
  );
}

function NotiRow({ n, gone, onOpen, buttons }: { n: Noti; gone: boolean; onOpen: () => void; buttons: ReactNode }) {
  const kind = kindOf(n.type);
  const unread = !n.read_at;
  const over = expired(n);
  const result = n.result ?? (over ? "답할 시간이 지난 요청이에요" : null);
  const tone = gone ? "bg-fill text-faint" : kind === "meeting" ? "bg-navy text-lime" : kind === "friend" ? "bg-sky-light text-navy" : "bg-fill text-gray-text";
  return (
    <li className={`rounded-xl ${unread ? "bg-surface shadow-[0_0_0_1px_var(--color-line)]" : ""}`}>
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 px-3.5 pt-3 text-left" style={{ paddingBottom: buttons || result ? 6 : 12 }}>
        <span className={`relative mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full ${tone}`}>
          <Icon name={gone ? "roomGone" : iconOf(n.type)} size={20} />
          {n.type === "deadline_host" && !gone && <span aria-label="2주 유지" className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-keep shadow-[0_0_0_2px_var(--color-cream)]" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-sm leading-snug ${unread ? "text-ink" : "text-sub"} ${gone ? "!text-faint" : ""}`}>{text(n)}</span>
          <span className="mt-0.5 flex items-center gap-1 text-caption font-normal text-sub">
            {unread && <span aria-label="안 읽음" className="size-1.5 rounded-full bg-navy" />}
            {ago(n.created_at)}
          </span>
        </span>
      </button>
      {result ? (
        <p className={`pb-3 pl-[66px] pr-3.5 text-caption font-semibold ${over ? "text-sub" : "text-navy"}`}>{result}</p>
      ) : buttons ? (
        <div className="flex gap-1.5 pb-3 pl-[66px] pr-3.5">{buttons}</div>
      ) : null}
    </li>
  );
}
