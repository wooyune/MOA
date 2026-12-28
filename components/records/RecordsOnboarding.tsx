"use client";

import { useEffect, useMemo, useState } from "react";
import Button from "@/components/common/Button";
import Checkbox from "@/components/common/Checkbox";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import { FlowerDot, useCategories, useDefaultCategoryName } from "@/components/calendar/CategorySheet";
import { errorText } from "@/lib/data";
import { collectFrom, enableRecords, previewRecords, type Preview } from "@/lib/records/api";
import { loadRecords } from "@/lib/records/store";
import { COLLECT_RANGES, DEFAULT_KEY, type CollectRange, type SyncResult } from "@/lib/records/types";
import { sb } from "@/lib/supabase/client";
import { RadioList } from "./parts";

export { DEFAULT_KEY };

/** 새로 들어온 수 토스트 문구 */
export function syncMessage(r: SyncResult | null | undefined) {
  if (!r || r.skipped) return null;
  const parts = [];
  if (r.added) parts.push(`지난 일정 ${r.added}개가 기록에 들어왔어요`);
  if (r.removed) parts.push(`원본이 지워진 기록 ${r.removed}개를 정리했어요`);
  return parts.join(" · ") || null;
}

/** L-00 처음 연결하기: 모을 카테고리 → 지난 일정 범위 → 미리보기. 컬렉션이 없는 사람이 기록 탭에서 엶 */
export default function RecordsOnboarding({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const categories = useCategories();
  const defaultName = useDefaultCategoryName();
  const [step, setStep] = useState<"pick" | "range" | "preview">("pick");
  const [picked, setPicked] = useState<string[]>([]);
  const [range, setRange] = useState<CollectRange>("all");
  const [names, setNames] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [counts, setCounts] = useState<Map<string, number> | null>(null);
  const [busy, setBusy] = useState(false);

  // 카테고리별 일정 수 (반복 일정은 하나로)
  useEffect(() => {
    void sb()
      .from("events")
      .select("category_id")
      .eq("kind", "personal")
      .is("scope_room_id", null)
      .then(({ data }) => {
        const m = new Map<string, number>();
        for (const r of (data ?? []) as { category_id: string | null }[]) {
          const k = r.category_id ?? DEFAULT_KEY;
          m.set(k, (m.get(k) ?? 0) + 1);
        }
        setCounts(m);
      });
  }, []);

  const rows = useMemo(
    () => [...(categories ?? []).map((c) => ({ key: c.id, name: c.name, color: c.color })), { key: DEFAULT_KEY, name: defaultName, color: null }],
    [categories, defaultName],
  );
  const nameOf = (k: string) => names[k] ?? rows.find((r) => r.key === k)?.name ?? "";

  const toPreview = async () => {
    setBusy(true);
    try {
      const p = await previewRecords(
        picked.filter((k) => k !== DEFAULT_KEY),
        picked.includes(DEFAULT_KEY),
        collectFrom(range),
      );
      setPreview(p);
      setStep("preview");
    } catch (e) {
      toast(errorText(e, "지난 일정을 세지 못했어요. 다시 시도해주세요."));
    } finally {
      setBusy(false);
    }
  };

  const finish = async (run: () => Promise<SyncResult>) => {
    setBusy(true);
    try {
      const res = await run();
      await loadRecords({ sync: false }).catch(() => {});
      toast(syncMessage(res) ?? "카테고리를 연결했어요");
      onClose();
    } catch (e) {
      toast(errorText(e, "연결하지 못했어요. 다시 시도해주세요."));
      setBusy(false);
    }
  };

  const start = () =>
    finish(() =>
      enableRecords(
        picked.map((k) => ({ category_id: k === DEFAULT_KEY ? null : k, name: nameOf(k).trim() || (k === DEFAULT_KEY ? defaultName : "") })),
        collectFrom(range),
      ),
    );

  const countOf = (k: string) =>
    (preview?.by_category ?? []).filter((b) => (b.category_id ?? DEFAULT_KEY) === k && (k !== DEFAULT_KEY || b.kind === "event")).reduce((s, b) => s + b.count, 0);

  const stepNo = step === "pick" ? 1 : step === "range" ? 2 : 3;
  const title = step === "pick" ? "어떤 일정을 모을까요?" : step === "range" ? "지난 일정도 넣을까요?" : `지난 일정 ${preview?.total ?? 0}개가 들어가요`;
  const back = step === "pick" ? onClose : step === "range" ? () => setStep("pick") : () => setStep("range");

  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      aside={<span className="text-caption font-bold text-sub">{stepNo}/3</span>}
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" disabled={busy} onClick={back}>
            {step === "pick" ? "취소" : "이전"}
          </Button>
          {step === "pick" && (
            <Button block disabled={!picked.length} onClick={() => setStep("range")}>
              다음
            </Button>
          )}
          {step === "range" && (
            <Button block loading={busy} onClick={toPreview}>
              다음
            </Button>
          )}
          {step === "preview" && (
            <Button block loading={busy} disabled={picked.some((k) => !nameOf(k).trim())} onClick={start}>
              기록 보기
            </Button>
          )}
        </div>
      }
    >
      {step === "pick" && (
        <div className="flex flex-col">
          <p className="pb-2 text-[13px] leading-normal text-sub">고른 카테고리의 일정이 끝나면 기록에 쌓여요. 카테고리 하나가 컬렉션 하나가 돼요.</p>
          {categories === null && <p className="py-4 text-center text-caption text-sub">불러오는 중…</p>}
          {rows.map((r) => (
            <Checkbox
              key={r.key}
              className="border-b border-line"
              checked={picked.includes(r.key)}
              onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.key] : p.filter((k) => k !== r.key)))}
            >
              <span className="flex items-center gap-2">
                <FlowerDot color={r.color} size={18} />
                <span className="text-body font-semibold">{r.name}</span>
                {counts && <span className="text-caption text-sub">일정 {counts.get(r.key) ?? 0}개</span>}
              </span>
            </Checkbox>
          ))}
          <p className="pt-3 text-caption leading-normal text-sub">확정된 모임은 모임방에서 내 카테고리를 고르면 같이 모여요.</p>
        </div>
      )}
      {step === "range" && <RadioList label="지난 일정 범위" options={COLLECT_RANGES} value={range} onPick={setRange} />}
      {step === "preview" && (
        <div className="flex flex-col gap-3 pb-1">
          <p className="text-[13px] leading-normal text-sub">컬렉션 이름은 카테고리 이름으로 만들어요. 여기서 바꿀 수 있어요.</p>
          {picked.map((k) => {
            const r = rows.find((x) => x.key === k);
            return (
              <div key={k} className="flex items-center gap-2">
                <FlowerDot color={r?.color ?? null} size={20} />
                <input
                  aria-label={`${r?.name} 컬렉션 이름`}
                  value={nameOf(k)}
                  maxLength={10}
                  onChange={(e) => setNames((n) => ({ ...n, [k]: e.target.value }))}
                  className="h-11 min-w-0 flex-1 rounded-lg bg-surface px-3 text-body shadow-[inset_0_0_0_1.5px_var(--color-border)] outline-none focus:shadow-[inset_0_0_0_2px_var(--color-navy)]"
                />
                <span className="w-16 shrink-0 text-right text-caption text-sub">{countOf(k)}개</span>
              </div>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}
