"use client";

import Button from "@/components/common/Button";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import { playDateLabel } from "@/lib/records/search";
import { updatePlays, useRecords } from "@/lib/records/store";

/** 제외한 기록 · 플레이하지 않은 회차. [복원]하면 목록으로 돌아감 */
export default function ExcludedList({ onClose }: { onClose: () => void }) {
  const { bundle } = useRecords();
  const toast = useToast();
  const works = new Map((bundle?.works ?? []).map((w) => [w.id, w]));
  const list = (bundle?.plays ?? [])
    .filter((p) => p.status === "excluded" || p.status === "not_played")
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  return (
    <Sheet full open onClose={onClose} title="제외한 기록">
      {!list.length ? (
        <p className="py-8 text-center text-body text-sub">제외한 기록이 없어요</p>
      ) : (
        <ul className="flex flex-col">
          {list.map((p) => (
            <li key={p.id} className="flex min-h-[60px] items-center gap-3 border-b border-line last:border-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-semibold">{works.get(p.work_id)?.title ?? p.src_title}</span>
                <span className="block truncate text-caption text-sub">
                  {playDateLabel(p)} · {p.status === "excluded" ? "기록에서 제외" : "플레이하지 않음"}
                </span>
              </span>
              <Button
                size="sm"
                variant="soft"
                onClick={() =>
                  updatePlays([p.id], { status: p.source_type === "manual" ? "confirmed" : "auto" }).then(
                    () => toast("기록에 다시 넣었어요"),
                    (e: Error) => toast(e.message),
                  )
                }
              >
                복원
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
