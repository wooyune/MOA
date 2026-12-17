"use client";
import { useState } from "react";
import Button from "@/components/common/Button";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import type { Work, Play, Collection } from "@/lib/records/types";
import Checkbox from "@/components/common/Checkbox";
import { confirmWork, loadRecords, updateWork, useRecords } from "@/lib/records/store";
import { rpc } from "@/lib/supabase/client";
import { playDateLabel } from "@/lib/records/search";
import DefaultCover from "./DefaultCover";
import PlayersPicker from "./PlayersPicker";
import { removeCovers, uploadCover, useCoverUrl } from "@/lib/records/cover";
import { useSession } from "@/lib/session";
export const field = "mt-1 block min-h-11 w-full rounded-lg bg-fill p-3 text-body text-ink";
export function Cover({ work, collection, preview }: { work: Pick<Work, "cover_path">; collection?: Collection; preview?: string | null }) {
  const url = useCoverUrl(preview ? null : work.cover_path);
  const src = preview ?? url;
  if (src)
    return (
      <div
        role="img"
        aria-label="작품 표지"
        className="aspect-[4/3] w-full rounded-md bg-fill bg-cover bg-center"
        style={{ backgroundImage: 'url("' + src + '")' }}
      />
    );
  return <DefaultCover color={collection?.color} icon={collection?.icon} />;
}
export function Journal({ work, collection }: { work: Work; collection?: Collection }) {
  const [editing, setEditing] = useState(false);
  return (
    <section className="rounded-xl bg-surface p-4 shadow-[0_0_0_1px_var(--color-line)]">
      <div className="flex items-center justify-between gap-1">
        <h2 className="text-body font-bold">나의 감상 {work.rating && <span className="text-navy">★ {work.rating}</span>}</h2>
        <Button variant="soft" size="sm" onClick={() => setEditing(true)}>
          표지 · 감상 편집
        </Button>
      </div>
      {work.one_liner && <p className="mt-2 break-all font-semibold">{work.one_liner}</p>}
      {work.review && <p className="mt-2 whitespace-pre-wrap break-all text-sm">{work.review}</p>}
      {work.spoiler_memo && (
        <details key={work.id} className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-navy">스포일러 메모 열기</summary>
          <p className="mt-2 whitespace-pre-wrap break-all">{work.spoiler_memo}</p>
        </details>
      )}
      {editing && <Edit work={work} collection={collection} close={() => setEditing(false)} />}
    </section>
  );
}
function Edit({ work, collection, close }: { work: Work; collection?: Collection; close: () => void }) {
  const [form, set] = useState(work),
    [busy, wait] = useState(false);
  // 고른 사진은 저장할 때 올림 (미리보기는 브라우저 안에서만)
  const [picked, setPicked] = useState<{ file: File; url: string } | null>(null);
  const { profile } = useSession();
  const toast = useToast();
  // 감상을 쓰면 "확인 전" 자동 회차도 참여한 것으로 (L-02: 후기·별점을 넣으면 "자동" 표시가 사라짐)
  const autoPlays = (useRecords().bundle?.plays ?? []).filter((p) => p.work_id === work.id && p.status === "auto");
  const [confirmAuto, setConfirmAuto] = useState(true);
  const wrote = !!(form.rating || form.one_liner?.trim() || form.review?.trim());
  async function save() {
    wait(true);
    try {
      const { rating, players, one_liner, spoiler_memo, review } = form;
      let cover_path = form.cover_path;
      if (picked && profile) cover_path = await uploadCover(profile.id, work.id, picked.file);
      await updateWork(work.id, {
        rating,
        players,
        cover_path,
        one_liner: one_liner?.trim() || null,
        review: review?.trim() || null,
        spoiler_memo: spoiler_memo?.trim() || null,
      });
      if (wrote && confirmAuto && autoPlays.length) await confirmWork(work.id);
      // 바뀐 표지의 예전 파일은 저장이 끝난 뒤 지움
      if (work.cover_path && work.cover_path !== cover_path) void removeCovers([work.cover_path]).catch(() => {});
      if (picked) URL.revokeObjectURL(picked.url);
      close();
      toast("감상을 저장했어요");
    } catch (e) {
      toast(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : "저장하지 못했어요. 다시 시도해 주세요.");
    } finally {
      wait(false);
    }
  }
  return (
    <Sheet full
      open
      onClose={() => !busy && close()}
      title="표지와 감상"
      footer={
        <Button block loading={busy} onClick={save}>
          저장
        </Button>
      }
    >
      <div className="flex flex-col gap-4 pb-2 text-sm">
        <div className="flex items-center gap-4">
          <div className="w-20 shrink-0">
            <Cover work={form} collection={collection} preview={picked?.url} />
          </div>
          <div>
            <label className="inline-flex cursor-pointer rounded-lg bg-lime px-3 py-2 font-bold focus-within:ring-2">
              표지 선택
              <input
                disabled={busy}
                className="sr-only"
                type="file"
                accept="image/jpeg,image/webp,image/png"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  e.target.value = "";
                  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
                    toast("8MB 이하 JPG, PNG, WebP 이미지를 선택해 주세요.");
                    return;
                  }
                  setPicked((old) => {
                    if (old) URL.revokeObjectURL(old.url);
                    return { file, url: URL.createObjectURL(file) };
                  });
                }}
              />
            </label>
            {(form.cover_path || picked) && (
              <button
                className="ml-2 min-h-11 text-sm text-sub"
                onClick={() => {
                  if (picked) URL.revokeObjectURL(picked.url);
                  setPicked(null);
                  set({ ...form, cover_path: null });
                }}
              >
                기본 표지
              </button>
            )}
            <p className="mt-2 text-caption text-sub">나만 보는 4:3 가로 표지로 줄여 올려요.</p>
          </div>
        </div>
        <PlayersPicker value={form.players} onChange={(players) => set({ ...form, players })} />
        <label>
          별점
          <select className={field} value={form.rating ?? 0} onChange={(e) => set({ ...form, rating: Number(e.target.value) || null })}>
            <option value="0">평가 안 함</option>
            {Array.from({ length: 10 }, (_, i) => 5 - i / 2).map((n) => (
              <option key={n} value={n}>
                ★ {n.toFixed(1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          한줄평
          <input maxLength={60} className={field} value={form.one_liner ?? ""} onChange={(e) => set({ ...form, one_liner: e.target.value })} />
        </label>
        <label>
          후기
          <textarea rows={4} className={field} maxLength={2000} value={form.review ?? ""} onChange={(e) => set({ ...form, review: e.target.value })} />
        </label>
        <details>
          <summary className="cursor-pointer font-bold text-navy">스포일러 메모 편집</summary>
          <textarea
            className={field}
            rows={4}
            maxLength={2000}
            aria-label="스포일러 메모"
            value={form.spoiler_memo ?? ""}
            onChange={(e) => set({ ...form, spoiler_memo: e.target.value })}
          />
        </details>
        {wrote && autoPlays.length > 0 && (
          <div className="rounded-lg bg-sky-light px-3 py-1">
            <Checkbox checked={confirmAuto} onChange={(e) => setConfirmAuto(e.target.checked)}>
              확인 전 회차 {autoPlays.length}개({autoPlays.map((p) => playDateLabel(p)).join(", ")})도 참여했어요로 바꾸기
            </Checkbox>
          </div>
        )}
      </div>
    </Sheet>
  );
}
export function Regroup({ work, plays, close, done }: { work: Work; plays: Play[]; close: () => void; done: () => void }) {
  const { bundle } = useRecords();
  const [to, pick] = useState(""),
    [split, choose] = useState(""),
    [title, name] = useState(work.title),
    [busy, wait] = useState(false);
  const toast = useToast();
  const options = bundle?.works.filter((w) => w.id !== work.id) ?? [];
  async function submit() {
    wait(true);
    try {
      await rpc("records_regroup", { p_from: work.id, p_to: to || null, p_split: split || null, p_title: title });
      await loadRecords({ sync: false });
      toast(split ? "새 작품으로 분리했어요" : "회차를 합쳤어요");
      close();
      if (!split) done();
    } catch (e) {
      toast(
        (e as Error).message?.includes("record_detail_conflict")
          ? "두 작품의 표지나 평가가 달라요. 먼저 정리해 주세요."
          : "목록을 새로 열어 다시 확인해 주세요.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <Sheet
      open
      title="작품 묶기 · 분리"
      onClose={close}
      footer={
        <Button block loading={busy} disabled={split ? !title.trim() : !to} onClick={submit}>
          {split ? "새 작품으로 분리" : "선택한 작품으로 합치기"}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        {plays.length > 1 && (
          <label>
            옮길 회차
            <select
              className={field}
              value={split}
              onChange={(e) => {
                choose(e.target.value);
                pick("");
              }}
            >
              <option value="">모든 회차 (제외한 회차 포함)</option>
              {plays.map((p, i) => (
                <option key={p.id} value={p.id}>
                  {i + 1}회 · {playDateLabel(p)}
                </option>
              ))}
            </select>
          </label>
        )}
        {split ? (
          <>
            <label>
              새 작품 이름
              <input className={field} maxLength={60} value={title} onChange={(e) => name(e.target.value)} />
            </label>
            <p>회차 메모와 참여자는 함께 옮겨요. 표지와 작품 후기는 원래 작품에 남아요.</p>
          </>
        ) : (
          <>
            <label>
              합칠 작품
              <select className={field} value={to} onChange={(e) => pick(e.target.value)}>
                <option value="">작품 선택</option>
                {options.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.title} · {bundle?.collections.find((c) => c.id === w.collection_id)?.name} ·{" "}
                    {bundle?.plays.find((p) => p.work_id === w.id)?.date ?? "날짜 모름"}
                  </option>
                ))}
              </select>
            </label>
            <p className="break-all">
              ‘{work.title}’의 모든 회차를 선택한 작품에 옮기고 현재 작품은 목록에서 지워요. 두 작품의 감상이 다르면 합치지 않아요. 원본 일정은 유지돼요.
            </p>
          </>
        )}
      </div>
    </Sheet>
  );
}
