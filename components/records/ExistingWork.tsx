"use client";
import { useEffect } from "react";
import { useSession } from "@/lib/session";
import { useRecords } from "@/lib/records/store";
import { buildViews, similar, playDateLabel } from "@/lib/records/search";
import { roles } from "@/lib/records/types";
import Chip from "@/components/common/Chip";

/**
 * L-07 기존 작품 안내 (일정 추가). 기록을 모으는 카테고리에 이름이 비슷한 작품이 있으면
 * [회차 추가](이 일정이 끝나면 그 작품의 회차로) / [새 작품으로 등록] 중에서 고름. 기본은 새 작품
 */
export default function ExistingWork(props: { title: string; category: string | null; value: string | null; onChange: (work: string | null) => void }) {
  const { settings } = useSession();
  return settings?.records_enabled ? <Hint {...props} /> : null;
}
function Hint({ title, category, value, onChange }: { title: string; category: string | null; value: string | null; onChange: (work: string | null) => void }) {
  const { bundle } = useRecords();
  const id = !bundle || title.trim().length < 2 ? null : category ? bundle.links.find((x) => x.category_id === category)?.collection_id : bundle.collections.find((c) => c.link_default)?.id;
  const match = id && bundle ? buildViews(bundle).find((v) => v.work.collection_id === id && similar(v.work.title, title)) : undefined;
  // 제목·카테고리를 바꿔 안내가 사라지거나 다른 작품이 되면 고른 것을 풀어 둠
  const stale = !!value && value !== match?.work.id;
  useEffect(() => {
    if (stale) onChange(null);
  }, [stale, onChange]);
  if (!match?.latest) return null;
  const add = value === match.work.id;
  return (
    <div className="mb-2 rounded-lg bg-sky-light p-3 text-sm">
      <p>
        이전에 기록한 작품이에요 · <b>{match.work.title}</b> · {playDateLabel(match.latest)}
        {match.latest.role ? ` · ${roles[match.latest.role]}` : ""} · {match.plays.length}회{" "}
        <a className="font-bold text-navy underline" target="_blank" rel="noopener noreferrer" href={"/records/w/" + match.work.id}>
          기록 보기
        </a>
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Chip selected={add} onClick={() => onChange(match.work.id)}>
          회차 추가
        </Chip>
        <Chip selected={!add} onClick={() => onChange(null)}>
          새 작품으로 등록
        </Chip>
      </div>
      <p className="mt-1 text-caption text-sub">{add ? "일정이 끝나면 이 작품의 다음 회차로 들어가요." : "일정이 끝나면 새 작품으로 들어가요."}</p>
    </div>
  );
}
