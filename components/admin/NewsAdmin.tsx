"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import Button from "@/components/common/Button";
import Chip from "@/components/common/Chip";
import EmptyState from "@/components/common/EmptyState";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import SelectField from "@/components/common/SelectField";
import Skeleton from "@/components/common/Skeleton";
import TextArea from "@/components/common/TextArea";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import NewsBody from "@/components/news/NewsBody";
import { Tag } from "@/components/room/RoomParts";
import { when } from "@/lib/admin";
import { HELP, helpOf } from "@/lib/guide";
import { NEWS_KINDS, NEWS_LABEL, NEWS_MAX, NEWS_TONE, TITLE_MAX, type AdminNews, type NewsText } from "@/lib/news";
import LoadFailed from "./LoadFailed";
import { useAdminLoad, useAdminRpc } from "./useAdminLoad";

const EMPTY: NewsText = { kind: "update", title: "", body: "", help: null };
const NO_HELP = "없음";
/** 고치는 글은 주소에 둠: 뒤로 가면 목록 */
const open = (id: number | "new") => window.history.pushState(null, "", `/admin/news?id=${id}`);
const close = () => window.history.replaceState(null, "", "/admin/news");

/** 소식 쓰기: 목록 ↔ 편집(미리보기 · 임시 저장 · 게시 · 내리기) */
export default function NewsAdmin() {
  const toast = useToast();
  const call = useAdminRpc();
  const { data, failed, load } = useAdminLoad<AdminNews[]>("admin_news");
  const param = useSearchParams().get("id");
  /** 저장하지 않은 글. 목록에 갔다 와도 남음 */
  const [edits, setEdits] = useState<Record<string, NewsText>>({});
  const [ask, setAsk] = useState<"on" | "off" | null>(null);
  const [busy, setBusy] = useState(false);

  if (!data)
    return (
      <>
        <h1 className="text-title1">새 소식</h1>
        {failed ? <LoadFailed onRetry={() => void load()} /> : <Skeleton className="h-64 w-full rounded-card" />}
      </>
    );

  const row = data.find((n) => String(n.id) === param) ?? null;
  if (!row && param !== "new")
    return (
      <>
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-title1">새 소식</h1>
          <Button onClick={() => open("new")}>
            <Icon name="plus" size={16} />
            소식 쓰기
          </Button>
        </div>
        {failed && <LoadFailed onRetry={() => void load()} />}
        {data.length === 0 ? (
          <EmptyState title="아직 쓴 소식이 없어요" description="게시하기 전까지 회원에게 보이지 않아요" />
        ) : (
          <ul className="rounded-xl bg-surface px-4">
            {data.map((n) => (
              <li key={n.id} className="border-b border-line last:border-0">
                <button type="button" onClick={() => open(n.id)} className="flex min-h-[62px] w-full items-center gap-3 py-3 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-bold [overflow-wrap:anywhere]">{n.title}</span>
                    <span className="text-caption text-sub">
                      {NEWS_LABEL[n.kind]} · {n.published_at ? when(n.published_at) : `마지막 저장 ${when(n.updated_at)}`}
                    </span>
                  </span>
                  <Tag tone={n.status === "published" ? "navy" : "line"}>{n.status === "published" ? "게시 중" : "임시 저장"}</Tag>
                  <Icon name="forward" size={16} className="shrink-0 text-sub" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </>
    );

  const key = row ? String(row.id) : "new";
  const form = edits[key] ?? row ?? EMPTY;
  const live = row?.status === "published";
  const ready = !!form.title.trim() && !!form.body.trim();
  const item = form.help ? helpOf(form.help) : null;
  const set = (patch: Partial<NewsText>) => setEdits((e) => ({ ...e, [key]: { kind: form.kind, title: form.title, body: form.body, help: form.help, ...patch } }));
  const forget = () =>
    setEdits((e) => {
      const rest = { ...e };
      delete rest[key];
      return rest;
    });
  const save = () => call<number>("admin_news_save", { p_id: row?.id ?? null, p_kind: form.kind, p_title: form.title.trim(), p_body: form.body.trim(), p_help: form.help });
  const done = async (text: string) => {
    forget();
    setAsk(null);
    toast(text);
    await load();
    close();
  };

  const onlySave = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await save();
      await done(live ? "고친 내용을 게시했어요" : "임시 저장했어요");
    } catch {
      toast("저장하지 못했어요. 다시 시도해 주세요");
    }
    setBusy(false);
  };
  const publish = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    let id = row?.id;
    try {
      if (on) id = await save();
      try {
        await call("admin_news_publish", { p_id: id, p_on: on });
        await done(on ? "소식을 게시했어요" : "게시를 내렸어요");
      } catch {
        toast(on ? "임시 저장은 했지만 게시하지 못했어요. 다시 시도해 주세요" : "내리지 못했어요. 다시 시도해 주세요");
        if (on && !row) {
          // 다시 누르면 같은 글로 이어지게: 새 글을 하나 더 만들지 않음
          await load();
          forget();
          window.history.replaceState(null, "", `/admin/news?id=${id}`);
        }
      }
    } catch {
      toast("저장하지 못했어요. 다시 시도해 주세요");
    }
    setBusy(false);
  };

  return (
    <>
      <div>
        <button type="button" onClick={close} className="-mt-2 flex h-11 items-center gap-1 text-[13px] font-bold text-navy">
          <Icon name="back" size={16} />
          목록
        </button>
        <h1 className="text-title1">{row ? "소식 고치기" : "소식 쓰기"}</h1>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section aria-label="소식 내용" className="flex min-w-0 flex-col gap-4">
          <div role="radiogroup" aria-label="종류" className="flex flex-wrap gap-x-1.5">
            {NEWS_KINDS.map((k) => (
              <Chip key={k} role="radio" aria-checked={form.kind === k} aria-pressed={undefined} selected={form.kind === k} onClick={() => set({ kind: k })} className="relative my-1 after:absolute after:-inset-y-1 after:inset-x-0">
                {NEWS_LABEL[k]}
              </Chip>
            ))}
          </div>
          <TextField label="제목" value={form.title} maxLength={TITLE_MAX} showCount autoComplete="off" onChange={(e) => set({ title: e.target.value })} />
          <TextArea label="내용" value={form.body} maxLength={NEWS_MAX} showCount hint="## 작은 제목, - 목록, **굵게**를 쓸 수 있어요" onChange={(e) => set({ body: e.target.value })} />
          <SelectField label="연결할 도움말" options={[NO_HELP, ...HELP.map((h) => h.q)]} value={item?.q ?? NO_HELP} onChange={(e) => set({ help: HELP[e.target.selectedIndex - 1]?.id ?? null })} />
          <div className="flex flex-wrap gap-2">
            <Button disabled={!ready || (live && !edits[key])} loading={busy && !ask} onClick={() => (live ? void onlySave() : setAsk("on"))}>
              {live ? "고친 내용 게시" : "게시하기"}
            </Button>
            {live ? (
              <Button variant="outline" disabled={busy} onClick={() => setAsk("off")}>
                게시 내리기
              </Button>
            ) : (
              <Button variant="outline" disabled={!ready || busy} onClick={() => void onlySave()}>
                임시 저장
              </Button>
            )}
          </div>
        </section>
        <section aria-label="회원에게 보이는 모습" className="flex min-w-0 flex-col gap-2 rounded-card bg-surface p-4 shadow-[0_0_0_1px_var(--color-line)]">
          <p className="text-caption text-sub">회원에게 보이는 모습</p>
          <span>
            <Tag tone={NEWS_TONE[form.kind]}>{NEWS_LABEL[form.kind]}</Tag>
          </span>
          <p className="text-base font-bold [overflow-wrap:anywhere]">{form.title.trim() || "제목"}</p>
          <NewsBody body={form.body.trim() || "내용"} help={form.help} />
          <p className="border-t border-line pt-3 text-caption font-normal leading-normal text-sub">게시하면 ⋯ 메뉴에 새 글 표시만 생겨요. 팝업과 푸시는 보내지 않아요. 고친 글은 새 글로 다시 표시하지 않아요.</p>
        </section>
      </div>
      <Modal
        open={!!ask}
        title={ask === "off" ? "게시를 내릴까요?" : "소식을 게시할까요?"}
        description={ask === "off" ? "회원에게 더 이상 보이지 않고 임시 저장으로 돌아가요. 다시 게시하면 새 글로 표시돼요." : "새 소식 기능이 보이는 모든 회원의 ⋯ 메뉴에 새 글 표시가 생겨요."}
        actions={ask ? [{ label: ask === "off" ? "내리기" : "게시", danger: ask === "off", busy, onClick: () => void publish(ask === "on") }] : []}
        onClose={() => !busy && setAsk(null)}
      />
    </>
  );
}
