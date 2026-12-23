import assert from "node:assert/strict";
import { test } from "node:test";
import { countStatus, dayInfo, freeLabel, keepOf, lockOn, offBoth, overlaps, windowEnd, type AvailDay, type HomeAvail } from "./avail";
import { asActive, type EventRow } from "./schedule";

const D = "2026-12-23"; // 수
const N = "2026-12-24";
const ALL = [0, 1, 2, 3, 4, 5, 6];
const ev = (id: string, date: string, s: number, e: number, patch: Partial<EventRow> = {}): EventRow => ({ id, kind: "personal", title: id, date, start_min: s * 60, end_min: e * 60, repeat_days: null, repeat_until: null, exceptions: null, ...patch });
const set = (date: string, mode: AvailDay["mode"], kind: AvailDay["kind"], s: number | null = null, e: number | null = null): AvailDay => ({ date, mode, kind, start_min: s === null ? null : s * 60, end_min: e === null ? null : e * 60, keep: [] });
const home = (p: Partial<HomeAvail> = {}): HomeAvail => ({ days: [], offs: [], routine: { online: [{ days: ALL, start: 19 * 60, end: 23 * 60 }], offline: null }, applyEvents: true, ...p });

test("온라인과 오프라인은 따로: 평소 온라인 시간이 오프라인에 쓰이지 않음", () => {
  assert.equal(dayInfo(home(), [], "online", D).status, "ok");
  assert.equal(dayInfo(home(), [], "offline", D).status, "unset");
  const h = home({ days: [set(D, "offline", "all")] });
  assert.equal(dayInfo(h, [], "offline", D).status, "ok");
  assert.equal(dayInfo(home({ days: [set(D, "online", "off")] }), [], "offline", D).status, "unset");
});

test("예전 하루 종일 불가능은 두 방식 모두, 한쪽만 직접 정하면 그쪽만 풀림", () => {
  const h = home({ offs: [D] });
  assert.ok(offBoth(h, D));
  assert.equal(dayInfo(h, [], "offline", D).why, "off");
  const h2 = { ...h, days: [set(D, "online", "all")] };
  assert.equal(offBoth(h2, D), false);
  assert.equal(dayInfo(h2, [], "online", D).status, "ok");
  assert.equal(dayInfo(h2, [], "offline", D).status, "none");
});

test("자정 넘는 일정은 색과 상관없이 다음 날 가능 시간에서 빠짐", () => {
  const h = home({ days: [set(N, "online", "all")] });
  for (const kind of ["personal", "meeting"] as const) {
    const i = dayInfo(h, [ev("밤", D, 23, 26, { kind })], "online", N);
    assert.equal(i.status, "part");
    assert.equal(freeLabel(i), "02:00~24:00");
  }
  // 자정에 끝나면 다음 날은 그대로
  assert.equal(dayInfo(h, [ev("끝", D, 20, 24)], "online", N).status, "ok");
});

test("시간 있는 기간은 그날 몫만, 시간 없는 기간은 고른 대로 빠짐", () => {
  const h = home({ days: [set(D, "online", "all"), set(N, "online", "all")] });
  const trip = ev("출장", D, 14, 24, { period_end_min: (24 + 18) * 60 });
  assert.equal(freeLabel(dayInfo(h, [trip], "online", D)), "00:00~14:00");
  assert.equal(freeLabel(dayInfo(h, [trip], "online", N)), "18:00~24:00");
  const off = ev("여행", D, 0, 24, { period_end_min: 48 * 60, all_day: true, blocks_day: false });
  assert.equal(dayInfo(h, [off], "online", N).status, "ok");
  assert.equal(dayInfo(h, [{ ...off, blocks_day: true }], "online", N).status, "none");
});

test("자동 반영을 끄면 개인 일정은 빼지 않고 알려 주기만, 확정 모임은 늘 빠짐", () => {
  const list = [ev("약속", D, 19, 20), ev("모임", D, 21, 22, { kind: "meeting" })];
  const i = dayInfo(home({ applyEvents: false }), list, "online", D);
  assert.deepEqual([i.skip.map((o) => o.event.id), i.cut.map((o) => o.event.id)], [["약속"], ["모임"]]);
  assert.equal(freeLabel(i), "19:00~21:00, 22:00 이후");
});

test("가능한 시간에 포함한 일정은 그 시간 그대로일 때만", () => {
  const e = ev("약속", D, 19, 20);
  const day = { ...set(D, "online", "all"), keep: overlaps([e], [D], 0, 1440).map(keepOf) };
  assert.equal(dayInfo(home({ days: [day] }), [e], "online", D).status, "ok");
  assert.equal(dayInfo(home({ days: [day] }), [{ ...e, end_min: 21 * 60 }], "online", D).status, "part");
});

test("시간 미정 확정 모임은 하루 전체를 비워 두고, 여러 날 상태를 셈", () => {
  const m = ev("모임", D, 0, 24, { kind: "meeting", all_day: true, blocks_day: true });
  assert.equal(lockOn([m], D)?.id, "모임");
  assert.equal(dayInfo(home(), [m], "online", D).why, "lock");
  assert.equal(countStatus(home(), [m], "online", [D, N]), "불가능 1일, 가능 1일");
});

test("루틴은 평소 플레이 가능 시간: 새로 저장한 값은 끝까지만, 예전 값은 플레이타임만큼 늘림", () => {
  const rule = { days: ALL, start: 14 * 60, end: 22 * 60 };
  const now = dayInfo(home({ routine: { online: asActive([rule]), offline: null } }), [], "online", D);
  assert.deepEqual([now.startOnly, windowEnd(now, 480), freeLabel(now)], [false, 22 * 60, "14:00~22:00"]);
  const old = dayInfo(home({ routine: { online: [rule], offline: null } }), [], "online", D);
  assert.deepEqual([old.startOnly, windowEnd(old, 480), freeLabel(old)], [true, 30 * 60, "14:00 이후"]);
});
