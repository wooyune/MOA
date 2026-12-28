import { isVisible, playMinutes, type Person, type Play, type RecordsBundle } from "./types";
import { orderPlays, playInPeriod } from "./search";
import { today, weekday } from "../time";
import type { Mode } from "../avail";

/** year: "" 전체 · "2026" 그해 · "2026-12" 그달 · "range" 직접 고른 기간 */
export function matchesPeriod(p: Play, year: string, from = "", to = "") {
  if (!year) return true;
  if (!p.date || p.date_precision === "unknown") return false;
  // 연도만 아는 기록은 1월로 적혀 있으니 달로 볼 때는 넣지 않음
  if (year !== "range") return p.date.startsWith(year) && (year.length < 7 || p.date_precision !== "year");
  // 검색 기간 필터와 같은 규칙 (월·연도만 아는 회차는 그 달·그해 전체가 기간 안이어야 함)
  return playInPeriod(p, from || null, to || null);
}
export function eligible(bundle: RecordsBundle, auto = true, now = today()) {
  return orderPlays(bundle.plays.filter((p) => isVisible(p) && (auto || p.status === "confirmed") && (!p.date || p.date <= now)));
}
export const minutes = (p: Play) => playMinutes(p);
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

/** 온라인·오프라인은 모임방에서 온 기록만 앎. 나머지는 짐작하지 않고 unknown */
export function modeCounts(plays: Play[], modes: Map<string, Mode | null>) {
  const out = { online: 0, offline: 0, unknown: 0 };
  for (const p of plays) out[(p.source_room_id && modes.get(p.source_room_id)) || "unknown"]++;
  return out;
}
const WEEK = "월화수목금토일";
/** 월요일부터 일요일까지. 날짜를 정확히 아는 기록만 */
export function weekdays(plays: Play[]): [string, number][] {
  const n = new Map(counts(plays.flatMap((p) => (p.date && p.date_precision === "day" ? ["일월화수목금토"[weekday(p.date)]] : []))));
  return [...WEEK].map((d) => [`${d}요일`, n.get(d) ?? 0]);
}
/** 그 기간에 처음 함께한 사람. 처음인지는 고른 기간이 아니라 모든 기록에서 봄 */
export const newPeople = (all: Play[], key: string, me?: string) => partners(all, me).filter((g) => g.first && matchesPeriod(g.first, key));

/** 월간("2026-12")·연간("2026") 결산과 통계 화면이 같이 쓰는 숫자 */
export function digest(all: Play[], key: string, modes: Map<string, Mode | null>, me?: string) {
  const plays = all.filter((p) => matchesPeriod(p, key));
  const day = weekdays(plays).sort((a, b) => b[1] - a[1])[0];
  return {
    ...summary(plays),
    plays,
    people: partners(plays, me),
    fresh: newPeople(all, key, me),
    gm: plays.filter((p) => p.role === "gm").length,
    mode: modeCounts(plays, modes),
    day: day[1] ? day[0] : null,
    topWork: counts(plays.map((p) => p.work_id))[0]?.[0] ?? null,
  };
}
