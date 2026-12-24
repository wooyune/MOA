"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import Icon from "@/components/common/Icon";
import Skeleton from "@/components/common/Skeleton";
import { Tag, type TagTone } from "@/components/room/RoomParts";
import { METRICS, SOURCES, type AdminStats, type MetricSource } from "@/lib/adminStats";
import LoadFailed from "./LoadFailed";
import { useAdminLoad } from "./useAdminLoad";

const TONE: Record<MetricSource, TagTone> = { "기존 DB": "navy", "일부만 기존": "sky", "새로 수집": "lime", 미측정: "line" };
const GROUPS = [...new Set(METRICS.map((m) => m.group))];

/** 이용 분석: 지표마다 값 · 분자/분모 · 출처. 누르면 계산 기준. 현황에서 ?m=지표로 오면 그 지표를 펼침 */
export default function Analysis() {
  const from = useSearchParams().get("m");
  const { data, failed, load } = useAdminLoad<AdminStats>("admin_stats", 30);
  const [open, setOpen] = useState(from);
  const ready = !!data;

  useEffect(() => {
    if (ready && from) document.getElementById(`m-${from}`)?.scrollIntoView({ block: "center" });
  }, [ready, from]);

  return (
    <>
      <h1 className="text-title1">이용 분석</h1>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-caption text-sub">
        {SOURCES.map((s) => (
          <li key={s.name} className="flex items-center gap-1.5">
            <Tag tone={TONE[s.name]}>{s.name}</Tag>
            {s.note}
          </li>
        ))}
      </ul>
      {!data ? (
        failed ? <LoadFailed onRetry={() => void load()} /> : <Skeleton className="h-96 w-full rounded-card" />
      ) : (
        GROUPS.map((g) => (
          <section key={g} aria-label={g} className="rounded-card bg-surface px-4 pb-1 pt-4">
            <h2 className="text-subtitle">{g}</h2>
            <ul>
              {METRICS.filter((m) => m.group === g).map((m) => {
                const v = m.value(data);
                const on = open === m.id;
                const facts = [[m.den ? "분자" : "세는 것", m.num], ["분모", m.den], ["주의", m.note]].filter((f) => f[1]);
                return (
                  <li key={m.id} id={`m-${m.id}`} className="border-b border-line last:border-0">
                    <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : m.id)} className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left">
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-1 md:flex-row md:items-center md:justify-between">
                        <span className="text-body font-semibold">{m.name}</span>
                        <Tag tone={TONE[m.source]}>{m.source}</Tag>
                      </span>
                      <span className="flex max-w-[50%] flex-col items-end text-right md:w-40">
                        <strong className={`tabular-nums ${/\d/.test(v.main) ? "text-subtitle" : "text-body font-normal text-sub"}`}>{v.main}</strong>
                        {v.sub && <span className="text-caption tabular-nums text-sub">{v.sub}</span>}
                      </span>
                      <Icon name="down" size={16} className={`shrink-0 text-sub transition-transform ${on ? "rotate-180" : ""}`} />
                    </button>
                    {on && (
                      <dl className="mb-3 flex flex-col gap-2 rounded-xl bg-routine p-4 text-sm leading-normal">
                        {facts.map(([k, t]) => (
                          <div key={k} className="md:flex md:gap-3">
                            <dt className="shrink-0 font-semibold text-sub md:w-20">{k}</dt>
                            <dd>{t}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </>
  );
}
