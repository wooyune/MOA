"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Button from "@/components/common/Button";
import Chip from "@/components/common/Chip";
import EmptyState from "@/components/common/EmptyState";
import Segmented from "@/components/common/Segmented";
import SelectField from "@/components/common/SelectField";
import Skeleton from "@/components/common/Skeleton";
import Switch from "@/components/common/Switch";
import TextArea from "@/components/common/TextArea";
import TopBar from "@/components/layout/TopBar";
import { Tag } from "@/components/room/RoomParts";
import { loadFeatures, useFeatures } from "@/lib/features";
import {
  BODY_MAX,
  BODY_MIN,
  bodyLength,
  dropDraft,
  KIND_LABEL,
  KINDS,
  loadDraft,
  saveDraft,
  SCREEN_LABEL,
  screenParam,
  SCREENS,
  STATUS_LABEL,
  STATUS_TONE,
  type Draft,
  type FeedbackKind,
  type MyFeedback,
} from "@/lib/feedback";
import { failCode, reportFail } from "@/lib/report";
import { useSession } from "@/lib/session";
import { rpc } from "@/lib/supabase/client";
import { today, toDateStr, shortDate } from "@/lib/time";

const HOLDER: Record<FeedbackKind, string> = {
  bug: "무엇을 했을 때 어떻게 됐는지 적어 주세요",
  idea: "어떤 기능이 있으면 좋을까요?",
  pain: "어떤 점이 불편했나요?",
  other: "궁금한 점을 적어 주세요",
};
type Tab = "send" | "mine";
/** 주소를 바꿔 두면 새로 고쳐도 보던 탭이 그대로 */
const show = (tab: Tab) => window.history.replaceState(null, "", tab === "mine" ? "/feedback?tab=mine" : "/feedback");

/** 의견 보내기 + 내가 보낸 의견 */
export default function FeedbackView() {
  const { user } = useSession();
  const tab: Tab = useSearchParams().get("tab") === "mine" ? "mine" : "send";
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
      <TopBar title="의견 보내기" />
      <div className="flex flex-col gap-5 px-4 pb-8 pt-1">
        <Segmented
          label="의견"
          value={tab}
          options={[
            { v: "send", label: "보내기" },
            { v: "mine", label: "내가 보낸 의견" },
          ]}
          onChange={show}
        />
        {user && (tab === "send" ? <SendForm key={user.id} uid={user.id} /> : <Mine key={user.id} />)}
      </div>
    </div>
  );
}

function SendForm({ uid }: { uid: string }) {
  const on = useFeatures().on("feedback");
  const from = useSearchParams().get("from");
  const [form, setForm] = useState<Draft>(() => loadDraft(uid) ?? { kind: "bug", screen: screenParam(from), body: "", reply: true });
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{ reply: boolean } | null>(null);

  // 주소로 바로 열었을 수 있어, 꺼져 있다고 말하기 전에 한 번 물음
  useEffect(() => {
    if (!on) void loadFeatures(true).then(() => setChecked(true));
  }, [on]);

  const set = (patch: Partial<Draft>) => {
    const next = { ...form, ...patch };
    setForm(next);
    saveDraft(uid, next);
  };

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const r = await rpc<string>("send_feedback", { p_kind: form.kind, p_screen: form.screen, p_body: form.body.trim(), p_wide: window.matchMedia("(min-width: 768px)").matches, p_reply: form.reply });
      if (r === "limit") setError("오늘은 5개까지 보낼 수 있어요. 내일 다시 보내 주세요.");
      else {
        // same: 바로 전에 보낸 것이 이미 도착함
        dropDraft();
        setSent({ reply: form.reply });
        setForm({ ...form, body: "" });
      }
    } catch (e) {
      reportFail("feedback", "send", e);
      if (failCode(e) === "denied") void loadFeatures(true); // 그 사이 기능이 꺼짐
      setError("보내지 못했어요. 다시 시도해 주세요.");
    }
    sending.current = false;
    setBusy(false);
  };

  if (sent)
    return (
      <div role="status" className="rounded-card bg-surface shadow-[0_0_0_1px_var(--color-line)]">
        <EmptyState
          title="의견을 보냈어요"
          description={sent.reply ? "답변이 오면 알림창에 알려 드려요" : "읽고 고치는 데 참고할게요"}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="soft" onClick={() => show("mine")}>
                보낸 의견 보기
              </Button>
              <Button variant="ghost" onClick={() => setSent(null)}>
                하나 더 보내기
              </Button>
            </div>
          }
        />
      </div>
    );
  if (!on)
    return checked ? (
      <EmptyState title="지금은 의견을 받지 않아요" description={form.body ? "쓰던 내용은 이 창을 닫기 전까지 남아 있어요" : "보낸 의견과 답변은 [내가 보낸 의견]에서 볼 수 있어요"} />
    ) : (
      <Skeleton className="h-64 w-full rounded-card" />
    );

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div className="flex flex-col gap-1">
        <h2 id="feedback-kind" className="text-subtitle">
          어떤 의견인가요?
        </h2>
        <div role="radiogroup" aria-labelledby="feedback-kind" className="flex flex-wrap gap-x-1.5">
          {KINDS.map((k) => (
            <Chip key={k} role="radio" aria-checked={form.kind === k} aria-pressed={undefined} selected={form.kind === k} onClick={() => set({ kind: k })} className="relative my-1 after:absolute after:-inset-y-1 after:inset-x-0">
              {KIND_LABEL[k]}
            </Chip>
          ))}
        </div>
      </div>
      <SelectField label="어느 화면인가요?" options={Object.values(SCREEN_LABEL)} value={SCREEN_LABEL[form.screen]} onChange={(e) => set({ screen: SCREENS[e.target.selectedIndex] })} />
      <TextArea label="내용" placeholder={HOLDER[form.kind]} hint={`${BODY_MIN}자 이상. 비밀번호나 초대 링크는 적지 마세요`} showCount maxLength={BODY_MAX} value={form.body} onChange={(e) => set({ body: e.target.value })} />
      <Switch label="답변을 받고 싶어요" description="앱 알림창으로 답변해요" checked={form.reply} onChange={(reply) => set({ reply })} />
      <div className="flex flex-col gap-2">
        {error && (
          <p role="alert" className="text-[13px] font-semibold text-danger-text">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" block loading={busy} disabled={bodyLength(form.body) < BODY_MIN}>
          보내기
        </Button>
        <p className="text-caption font-normal leading-normal text-sub">의견과 함께 기기 종류(모바일 · PC)만 전달돼요. 일정과 모임 내용은 붙지 않아요.</p>
      </div>
    </form>
  );
}

const day = (iso: string) => {
  const d = toDateStr(new Date(iso));
  return d === today() ? "오늘" : shortDate(d);
};

function Mine() {
  const { unread } = useSession();
  const [list, setList] = useState<MyFeedback[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  // 새 알림(답변)이 오면 다시 읽음
  useEffect(() => {
    let live = true;
    rpc<MyFeedback[]>("my_feedback").then(
      (v) => live && (setList(v), setFailed(false)),
      (e) => live && (reportFail("feedback", "load", e), setFailed(true)),
    );
    return () => void (live = false);
  }, [turn, unread]);

  if (!list)
    return failed ? (
      <EmptyState
        title="불러오지 못했어요"
        description="인터넷 연결을 확인하고 다시 시도해 주세요"
        action={
          <Button variant="soft" onClick={() => setTurn(turn + 1)}>
            다시 시도
          </Button>
        }
      />
    ) : (
      <Skeleton className="h-64 w-full rounded-card" />
    );
  if (!list.length)
    return (
      <EmptyState
        title="아직 보낸 의견이 없어요"
        action={
          <Button variant="soft" onClick={() => show("send")}>
            의견 보내기
          </Button>
        }
      />
    );
  return (
    <ul className="flex flex-col gap-3">
      {list.map((f) => (
        <li key={f.id} className="flex flex-col gap-2 rounded-card bg-surface p-4 shadow-[0_0_0_1px_var(--color-line)]">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone={STATUS_TONE[f.status]}>{STATUS_LABEL[f.status]}</Tag>
            <span className="text-caption text-sub">
              {KIND_LABEL[f.kind]} · {SCREEN_LABEL[f.screen]} · {day(f.created_at)}
            </span>
          </div>
          <p className="whitespace-pre-wrap text-body [overflow-wrap:anywhere]">{f.body}</p>
          {f.reply ? (
            <div className="rounded-lg bg-routine px-3.5 py-3">
              <p className="text-caption font-bold">운영자 답변</p>
              <p className="mt-1 whitespace-pre-wrap text-body [overflow-wrap:anywhere]">{f.reply}</p>
            </div>
          ) : (
            f.want_reply && <p className="text-caption text-sub">답변이 오면 알림창에 알려 드려요</p>
          )}
        </li>
      ))}
    </ul>
  );
}
