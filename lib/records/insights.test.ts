import assert from "node:assert/strict";
import { digest, eligible, matchesPeriod, partners, summary } from "./insights";
import type { Play, RecordsBundle } from "./types";
const plays = [
  ["감자", "수박", "감자", "나"],
  ["고구마", "사과"],
  ["감자", "복숭아"],
].map((names, i) => ({
  id: String(i),
  work_id: "저택",
  role: i ? "gm" : "player",
  status: i ? "confirmed" : "auto",
  date: "2026-0" + (3 + i * 2) + "-01",
  date_precision: "day",
  start_min: i * 60,
  end_min: i === 2 ? null : 180,
  people: names.map((id) => ({ id })),
})) as Play[];
const bundle = {
  plays: [...plays, { ...plays[1], status: "excluded" }, { ...plays[1], status: "not_played" }, { ...plays[1], date: "2099-01-01" }],
} as RecordsBundle;
const list = eligible(bundle, true, "2026-12-31"),
  result = summary(list),
  friends = partners(list, "나");
assert.deepEqual(
  [result.works, result.count, friends.length, friends[0].count, list.filter((p) => p.role === "gm").length, result.average],
  [1, 3, 5, 2, 2, 150],
);
assert.equal(eligible(bundle, false, "2026-12-31").length, 2);
assert(!matchesPeriod({ ...list[0], date: null }, "2026"));
assert(matchesPeriod({ ...list[0], date_precision: "year" }, "2026"));
assert(!matchesPeriod({ ...list[0], date_precision: "year" }, "range", "2026-03-01", "2026-09-30"));

// 월간·연간 결산
{
  const base = { ...plays[0], people: [], role: null } as unknown as Play;
  const at = (date: string, more: Partial<Play> = {}): Play => ({ ...base, id: date, date, ...more });
  const who = (id: string) => ({ id, name: id, role: null });
  const all = [
    at("2025-11-05", { people: [who("a")] }),
    at("2026-01-01", { date_precision: "year", people: [who("c")] }),
    at("2026-01-09", { people: [who("a"), who("b")], role: "gm", source_room_id: "r1" }),
    at("2026-01-16", { people: [who("a")], source_room_id: "r2" }),
    at("2026-02-02", { source_room_id: "gone" }),
  ];
  const modes = new Map([["r1", "online"], ["r2", null]] as const);
  const jan = digest(all, "2026-01", modes, "me");
  assert.deepEqual([jan.count, jan.gm, jan.day], [2, 1, "금요일"]); // 연도만 아는 기록은 1월에 넣지 않음
  assert.deepEqual(jan.fresh.map((g) => g.person.id), ["b"]); // a는 작년에 이미 함께함
  assert.deepEqual(jan.mode, { online: 1, offline: 0, unknown: 1 }); // 미정 방은 짐작하지 않음
  const year = digest(all, "2026", modes, "me");
  assert.deepEqual([year.count, year.fresh.map((g) => g.person.id).sort()], [4, ["b", "c"]]);
  assert.deepEqual(year.people[0].person.id, "a");
  assert.deepEqual(year.mode, { online: 1, offline: 0, unknown: 3 });
  assert.deepEqual([digest(all, "2030", modes).day, digest(all, "2030", modes).topWork], [null, null]);
}
