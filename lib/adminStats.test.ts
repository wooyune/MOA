import assert from "node:assert/strict";
import { test } from "node:test";
import { METRICS, partText, rateText, runs, ticks, type AdminStats } from "./adminStats";

test("비율: 20 미만은 수만, 분모가 없거나 모으기 전이면 자료 없음", () => {
  assert.deepEqual(rateText({ num: 14, den: 25 }), { main: "56%", sub: "14/25명" });
  assert.deepEqual(rateText({ num: 5, den: 11 }), { main: "5/11명", sub: "표본 적음" });
  assert.deepEqual(rateText({ num: 0, den: 19 }), { main: "0/19명", sub: "표본 적음" });
  assert.deepEqual(rateText({ num: 0, den: 20 }), { main: "0%", sub: "0/20명" });
  assert.deepEqual(rateText({ num: 21, den: 29 }, "개"), { main: "72%", sub: "21/29개" });
  assert.deepEqual(rateText({ num: 0, den: 0 }), { main: "자료 없음", sub: "" });
  assert.deepEqual(rateText(null), { main: "자료 없음", sub: "" });
  assert.equal(partText(63, 97), "63명 · 65%");
  assert.equal(partText(3, 19, "개"), "3개");
});

test("눈금은 정수 4개이고 가장 큰 값을 넘거나 같음", () => {
  for (const max of [0, 1, 2, 3, 4, 7, 9, 28, 31, 100, 3001]) {
    const t = ticks(max);
    assert.equal(t.length, 4);
    assert.ok(t.every(Number.isInteger) && t[0] === 0 && t[3] >= max, `${max}: ${t}`);
  }
  assert.deepEqual(ticks(28), [0, 10, 20, 30]);
});

test("빈 날은 앞뒤 선과 이어지지 않게 나뉨", () => {
  const n = (...v: (number | null)[]) => v.map((x) => ({ n: x }));
  assert.deepEqual(runs(n(null, null, 3, 0, null, 5)), [
    { empty: true, from: 0, to: 1 },
    { empty: false, from: 2, to: 3 },
    { empty: true, from: 4, to: 4 },
    { empty: false, from: 5, to: 5 },
  ]);
  assert.deepEqual(runs([]), []);
});

test("모으기 전: 새로 모으는 지표는 0이 아니라 자료 없음", () => {
  const s: AdminStats = {
    members: { total: 3, joined: 1 }, active: { today: null, wau: null, mau: null, days: [{ day: "2026-12-23", n: null }] }, devices: null,
    rates: { d7: null, d30: null, confirm14: null, second30: null, invite_host30: null, guest_signup30: null }, confirmDays: null,
    rooms: { created: 0, confirmed: null, deleted: null, online: 0, offline: 0, unset: 0 }, guests: null, records: { on: 0, has: 0, reviewed: 0 }, since: null, until: null, todo: null,
  };
  for (const m of METRICS) assert.equal(m.value(s).main === "자료 없음", !["members", "mode", "records", "invite_open"].includes(m.id), m.id);
  assert.equal(new Set(METRICS.map((m) => m.id)).size, METRICS.length);
});
