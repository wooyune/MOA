"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Button from "@/components/common/Button";
import Chip from "@/components/common/Chip";
import EmptyState from "@/components/common/EmptyState";
import Icon from "@/components/common/Icon";
import SelectField from "@/components/common/SelectField";
import Skeleton from "@/components/common/Skeleton";
import TextArea from "@/components/common/TextArea";
import { useToast } from "@/components/common/Toast";
import { Tag } from "@/components/room/RoomParts";
import { when } from "@/lib/admin";
import { BODY_MAX, KIND_LABEL, SCREEN_LABEL, STATUS_LABEL, STATUS_TONE, STATUSES, type FeedbackStatus, type MyFeedback } from "@/lib/feedback";
import LoadFailed from "./LoadFailed";
import { useAdminRpc } from "./useAdminLoad";

type Row = MyFeedback & { wide: boolean; dup_of: number | null; /** 이 의견에 묶인 수 */ dups: number };
type Data = { items: Row[]; counts: Record<FeedbackStatus, number> };
type Filter = FeedbackStatus | null;

const PAGE = 50; // DB admin_feedback와 같음
const NO_DUP = "묶지 않음";
const brief = (r: Row) => `#${r.id} ${[...r.body.replace(/\s+/g, " ")].slice(0, 18).join("")}`;
/** 고른 의견은 주소에 둠: 모바일에서 뒤로 가면 목록 */
const open = (id: number) => window.history.pushState(null, "", `/admin/feedback?id=${id}`);
const close = () => window.history.replaceState(null, "", "/admin/feedback");

/** 의견 처리: 목록 + 고른 의견(상태 · 묶기 · 답변). 보낸 사람은 DB에서부터 나오지 않음 */
export default function FeedbackAdmin() {
  const toast = useToast();
  const call = useAdminRpc();
  const id = Number(useSearchParams().get("id"));
  const [filter, setFilter] = useState<Filter>(null);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 거르기에서 빠져도 보고 있던 의견은 그대로 보이게 */
  const [seen, setSeen] = useState<Row | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const turn = useRef(0);

  /** 처음부터 다시 읽음. 늦게 온 앞 요청의 답은 버림 */
  const load = useCallback(
    async (status: Filter) => {
      const mine = ++turn.current;
      try {
        const v = await call<Data>("admin_feedback", { p_status: status, p_before: null });
        if (mine !== turn.current) return;
        setData(v);
        setEnd(v.items.length < PAGE);
        setFailed(false);
      } catch {
        if (mine === turn.current) setFailed(true);
      }
    },
    [call],
  );
  useEffect(() => {
    const t = setTimeout(() => void load(null), 0);
    return () => clearTimeout(t);
  }, [load]);

  const pick = (status: Filter) => {
    setFilter(status);
    setData((d) => d && { ...d, items: [] });
    setEnd(true);
    void load(status);
  };
  const more = async () => {
    if (!data || busy) return;
    setBusy(true);
    const mine = turn.current;
    try {
      const v = await call<Data>("admin_feedback", { p_status: filter, p_before: data.items[data.items.length - 1].id });
      if (mine === turn.current) {
        setData({ items: [...data.items, ...v.items], counts: v.counts });
        setEnd(v.items.length < PAGE);
      }
    } catch {
      toast("불러오지 못했어요. 다시 시도해 주세요");
    }
    setBusy(false);
  };

  const row = data?.items.find((r) => r.id === id) ?? (seen?.id === id ? seen : null);

  /** 저장하고, 바뀐 칸을 고친 뒤 목록과 개수를 다시 읽음 */
  const save = async (fn: string, args: Record<string, unknown>, next: Row, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await call(fn, args);
      setSeen(next);
      setData((d) => d && { ...d, items: d.items.map((r) => (r.id === next.id ? next : r)) });
      toast(done);
      await load(filter);
    } catch {
      toast("저장하지 못했어요. 다시 시도해 주세요");
    }
    setBusy(false);
  };

  if (!data) return (
    <>
      <h1 className="text-title1">의견</h1>
      {failed ? <LoadFailed onRetry={() => void load(filter)} /> : <Skeleton className="h-64 w-full rounded-card" />}
    </>
  );

  const total = STATUSES.reduce((n, s) => n + data.counts[s], 0);
  const answer = row ? (answers[row.id] ?? row.reply ?? "") : "";
  // 원본이 될 수 있는 것: 목록에 불러온, 다른 곳에 묶이지 않은 의견
  const others = row ? data.items.filter((r) => r.id !== row.id && !r.dup_of) : [];
  const dup = row?.dup_of ? (others.find((r) => r.id === row.dup_of) ?? { ...row, id: row.dup_of, body: "" }) : null;
  const choices = dup && !others.includes(dup) ? [dup, ...others] : others;

  return (
    <>
      <h1 className="text-title1">의견</h1>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section aria-label="의견 목록" className={`flex-col gap-3 ${row ? "hidden lg:flex" : "flex"}`}>
          <div role="group" aria-label="상태로 거르기" className="flex flex-wrap gap-x-1.5">
            {[null, ...STATUSES].map((s) => (
              <Chip key={s ?? "all"} selected={filter === s} onClick={() => pick(s)} className="relative my-1 after:absolute after:-inset-y-1 after:inset-x-0">
                {s ? `${STATUS_LABEL[s]} ${data.counts[s]}` : `전체 ${total}`}
              </Chip>
            ))}
          </div>
          {failed ? (
            <LoadFailed onRetry={() => void load(filter)} />
          ) : data.items.length === 0 ? (
            (filter ? data.counts[filter] : total) > 0 ? <Skeleton className="h-64 w-full rounded-card" /> : <EmptyState title={filter ? "이 상태의 의견이 없어요" : "아직 받은 의견이 없어요"} />
          ) : (
            <ul className="flex flex-col gap-1 rounded-card bg-surface p-1.5">
              {data.items.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    aria-current={r.id === id ? "true" : undefined}
                    onClick={() => {
                      setSeen(r);
                      open(r.id);
                    }}
                    className={`flex w-full flex-col gap-1.5 rounded-xl px-3 py-3 text-left ${r.id === id ? "bg-sky-light" : "hover:bg-fill"}`}
                  >
                    <span className="flex w-full flex-wrap items-center gap-2">
                      <Tag tone={r.id === id && STATUS_TONE[r.status] === "sky" ? "mid" : STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Tag>
                      <span className="text-caption text-sub">{KIND_LABEL[r.kind]}</span>
                      {r.want_reply && !r.reply && (
                        <span className="ml-auto">
                          <Tag tone="line">답변 희망</Tag>
                        </span>
                      )}
                    </span>
                    <span className="line-clamp-2 text-sm [overflow-wrap:anywhere]">{r.body}</span>
                    <span className="text-caption text-sub">
                      #{r.id} · {when(r.created_at)}
                      {r.dup_of && ` · 같은 의견 #${r.dup_of}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!end && (
            <Button variant="soft" block loading={busy} onClick={() => void more()}>
              더 보기
            </Button>
          )}
        </section>

        {row ? (
          <section aria-label="고른 의견" className="flex min-w-0 flex-col gap-4 rounded-card bg-surface p-4 md:p-5">
            <button type="button" onClick={close} className="-my-2 flex h-11 items-center gap-1 self-start text-[13px] font-bold text-navy lg:hidden">
              <Icon name="back" size={16} />
              목록
            </button>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-subtitle">
                #{row.id} {KIND_LABEL[row.kind]}
              </h2>
              <span className="text-caption text-sub">{when(row.created_at)}</span>
            </div>
            <p className="whitespace-pre-wrap text-base leading-normal [overflow-wrap:anywhere]">{row.body}</p>
            <div className="flex flex-wrap gap-1.5">
              <Tag tone="fill">{SCREEN_LABEL[row.screen]}</Tag>
              <Tag tone="fill">{row.wide ? "PC" : "모바일"}</Tag>
              <Tag tone="fill">{row.want_reply ? "답변 희망" : "답변 안 받음"}</Tag>
            </div>

            <div className="flex flex-col gap-1 border-t border-line pt-4">
              <h3 className="text-sm font-bold">처리 상태</h3>
              {row.dup_of ? (
                <p className="text-body">
                  {STATUS_LABEL[row.status]} <span className="text-[13px] text-sub">· #{row.dup_of}의 상태를 따라가요</span>
                </p>
              ) : (
                <div role="radiogroup" aria-label="처리 상태" className="flex flex-wrap gap-x-1.5">
                  {STATUSES.map((s) => (
                    <Chip
                      key={s}
                      role="radio"
                      aria-checked={row.status === s}
                      aria-pressed={undefined}
                      selected={row.status === s}
                      disabled={busy}
                      onClick={() => row.status !== s && void save("admin_feedback_set", { p_id: row.id, p_status: s, p_dup: null }, { ...row, status: s }, "상태를 바꿨어요")}
                      className="relative my-1 after:absolute after:-inset-y-1 after:inset-x-0"
                    >
                      {STATUS_LABEL[s]}
                    </Chip>
                  ))}
                </div>
              )}
            </div>

            {row.dups > 0 ? (
              <p className="text-[13px] text-sub">이 의견에 {row.dups}개가 묶여 있어요. 상태를 바꾸면 함께 바뀌어요.</p>
            ) : (
              <SelectField
                label="같은 의견으로 묶기"
                hint="목록에 불러온 의견에서 골라요. 묶으면 그 의견의 상태를 따라가요."
                disabled={busy}
                options={[NO_DUP, ...choices.map(brief)]}
                value={dup ? brief(dup) : NO_DUP}
                onChange={(e) => {
                  const to = choices[e.target.selectedIndex - 1] ?? null;
                  void save("admin_feedback_set", { p_id: row.id, p_status: row.status, p_dup: to?.id ?? null }, { ...row, dup_of: to?.id ?? null, status: to?.status ?? row.status }, to ? "같은 의견으로 묶었어요" : "묶음을 풀었어요");
                }}
              />
            )}

            {row.want_reply ? (
              <div className="flex flex-col gap-2">
                <TextArea label="답변" placeholder="회원에게 보일 답변을 적어 주세요" showCount maxLength={BODY_MAX} value={answer} onChange={(e) => setAnswers({ ...answers, [row.id]: e.target.value })} />
                <Button
                  loading={busy}
                  disabled={!answer.trim() || answer.trim() === row.reply}
                  onClick={() => void save("admin_feedback_reply", { p_id: row.id, p_text: answer.trim() }, { ...row, reply: answer.trim() }, row.reply ? "답변을 고쳤어요" : "답변을 보냈어요")}
                >
                  {row.reply ? "답변 고치기" : "답변 보내기"}
                </Button>
                <p className="text-caption font-normal leading-normal text-sub">
                  처음 답할 때만 회원에게 알림이 가요. 고친 답변은 [내가 보낸 의견]에 바로 보여요. 보낸 사람 이름은 이 화면에 나오지 않아요.
                </p>
              </div>
            ) : (
              <p className="text-[13px] text-sub">답변을 원하지 않은 의견이라 답변 칸이 없어요.</p>
            )}
          </section>
        ) : (
          <div className="hidden rounded-card bg-surface px-6 py-16 text-center text-body text-sub lg:block">왼쪽에서 의견을 골라 주세요</div>
        )}
      </div>
    </>
  );
}
