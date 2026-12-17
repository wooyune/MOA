import assert from "node:assert/strict";
import { eligible, matchesPeriod, partners, summary } from "./insights";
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
