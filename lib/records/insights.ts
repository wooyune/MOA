import { isVisible, type Person, type Play, type RecordsBundle } from "./types";
import { orderPlays, playInPeriod } from "./search";
import { today } from "../time";

export function matchesPeriod(p: Play, year: string, from = "", to = "") {
  if (!year) return true;
  if (!p.date || p.date_precision === "unknown") return false;
  if (year !== "range") return p.date.startsWith(year);
  // 검색 기간 필터와 같은 규칙 (월·연도만 아는 회차는 그 달·그해 전체가 기간 안이어야 함)
  return playInPeriod(p, from || null, to || null);
}
export function eligible(bundle: RecordsBundle, auto = true, now = today()) {
  return orderPlays(bundle.plays.filter((p) => isVisible(p) && (auto || p.status === "confirmed") && (!p.date || p.date <= now)));
}
export const minutes = (p: Play) => (p.start_min == null || p.end_min == null ? 0 : p.end_min - p.start_min);
export function summary(plays: Play[]) {
  const timed = plays.filter((p) => minutes(p) > 0);
  const total = timed.reduce((n, p) => n + minutes(p), 0);
  const dated = plays.filter((p) => p.date);
  return {
    count: plays.length,
    works: new Set(plays.map((p) => p.work_id)).size,
    total,
    average: timed.length ? Math.round(total / timed.length) : 0,
    first: dated[0],
    last: dated.at(-1),
    longest: timed.sort((a, b) => minutes(b) - minutes(a))[0],
  };
}
export function partners(plays: Play[], me?: string) {
  const groups = new Map<string, { person: Person; list: Play[] }>();
  for (const p of plays) {
    const seen = new Set([me]);
    for (const x of p.people ?? []) {
      if (seen.has(x.id)) continue;
      seen.add(x.id);
      const group = groups.get(x.id) ?? { person: x, list: [] as Play[] };
      group.list.push(p);
      group.person = x;
      groups.set(x.id, group);
    }
  }
  return Array.from(groups.values(), (g) => ({
    ...g,
    ...summary(g.list),
    gm: g.list.filter((p) => p.people?.some((x) => x.id === g.person.id && x.role === "gm")).length,
  })).sort((a, b) => b.count - a.count);
}
export function counts(keys: string[]) {
  const map = new Map<string, number>();
  for (const key of keys) map.set(key, (map.get(key) ?? 0) + 1);
  return [...map].sort((a, b) => b[1] - a[1]);
}
export const teams = (plays: Play[]) =>
  counts(
    plays
      .map(
        (p) =>
          p.people
            ?.map((x) => x.id)
            .sort()
            .join(",") ?? "",
      )
      .filter((key) => key.includes(",")),
  );
