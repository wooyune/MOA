import { NONE, partText } from "@/lib/adminStats";

const COLOR = ["bg-navy", "bg-sky", "bg-gray-strong"] as const;

/** 전체를 셋까지 나눈 막대. 색만으로 구분하지 않게 이름과 숫자를 늘 함께 보임 */
export default function ShareBar({ rows, unit }: { rows: readonly { name: string; n: number }[]; unit?: "명" | "개" }) {
  const total = rows.reduce((a, r) => a + r.n, 0);
  if (!total) return <p className="py-2 text-body text-sub">{NONE}</p>;
  return (
    <>
      <div aria-hidden className="my-2.5 flex h-3.5 gap-0.5 overflow-hidden rounded-xs">
        {rows.map((r, i) => r.n > 0 && <i key={r.name} className={COLOR[i]} style={{ width: `${(r.n / total) * 100}%` }} />)}
      </div>
      <dl>
        {rows.map((r, i) => (
          <div key={r.name} className="flex min-h-8 items-center gap-2 text-sm">
            <span aria-hidden className={`size-2.5 shrink-0 rounded-2xs ${COLOR[i]}`} />
            <dt>{r.name}</dt>
            <dd className="ml-auto font-bold tabular-nums">{partText(r.n, total, unit)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
