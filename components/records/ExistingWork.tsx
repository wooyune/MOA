"use client";
import { useSession } from "@/lib/session";
import { useRecords } from "@/lib/records/store";
import { buildViews, similar, playDateLabel } from "@/lib/records/search";
import { roles } from "@/lib/records/types";

export default function ExistingWork(props: { title: string; category: string | null }) {
  const { settings } = useSession();
  return settings?.records_enabled && props.title.trim().length > 1 ? <Hint {...props} /> : null;
}
function Hint({ title, category }: { title: string; category: string | null }) {
  const { bundle } = useRecords();
  if (!bundle) return null;
  const id = category ? bundle.links.find((x) => x.category_id === category)?.collection_id : bundle.collections.find((c) => c.link_default)?.id;
  if (!id) return null;
  const match = buildViews(bundle).find((v) => v.work.collection_id === id && similar(v.work.title, title));
  if (!match?.latest) return null;
  return (
    <div className="rounded-lg bg-sky-light p-3 text-sm">
      비슷한 작품이 있어요 · {playDateLabel(match.latest)} {match.latest.role && roles[match.latest.role]}{" "}
      <a className="font-bold text-navy underline" target="_blank" rel="noopener noreferrer" href={"/records/w/" + match.work.id}>
        기록 보기
      </a>
    </div>
  );
}
