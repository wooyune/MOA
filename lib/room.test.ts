import assert from "node:assert/strict";
import { test } from "node:test";
import { computeRoom, peopleText, waitingOf, type AvailRow } from "./room";
import { guestMember } from "./roomGuests";
import type { EventRow } from "./schedule";
import type { RoomWithMembers } from "./rooms";
import { addDays, today } from "./time";

const t = today();
const day = (n: number) => addDays(t, n);
const members = ["a", "b", "c"].map((id) => guestMember("room", { id, nickname: id, joined_at: t, submitted_at: t }));
const room = (patch: Partial<RoomWithMembers> = {}) =>
  ({ id: "room", room_members: members, capacity: 3, min_members: null, playtime_min: 120, range_start: day(1), range_end: day(12), pref_start: 1140, pref_end: 1440, use_time: true, ...patch }) as RoomWithMembers;
const full = (user_id: string, n: number): AvailRow => ({ user_id, date: day(n), start_min: 0, end_min: 1440 });

test("추천은 전원 가능 3개 + 1명 안 됨 2개, 각각 가까운 날짜순 (시간 포함/날짜만 같음)", () => {
  // 1~4일은 c가 안 되고, 5~10일은 모두 됨
  const avail = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((n) => [full("a", n), full("b", n), ...(n >= 5 ? [full("c", n)] : [])]);
  for (const use_time of [true, false]) {
    const c = computeRoom(room({ use_time }), members, avail, []).candidates;
    assert.deepEqual(c.map((x) => [x.date, x.status]), [[day(5), "all"], [day(6), "all"], [day(7), "all"], [day(1), "minus1"], [day(2), "minus1"]]);
    assert.deepEqual(c[3].missing, ["c"]);
  }
});

test("전원 가능이 모자라도 1명 안 됨은 2개까지만", () => {
  const avail = [1, 2, 3, 4].flatMap((n) => [full("a", n), full("b", n)]);
  assert.equal(computeRoom(room(), members, avail, []).candidates.length, 2);
});

test("날짜만: 시간이 안 겹쳐도 되는 날이고, 같은 데이터로 시간을 켜면 안 됨", () => {
  const avail = [
    { user_id: "a", date: day(1), start_min: 600, end_min: 720 },
    { user_id: "b", date: day(1), start_min: 1140, end_min: 1320 },
    { user_id: "c", date: day(1), start_min: 840, end_min: 960 },
  ];
  assert.equal(computeRoom(room({ use_time: false }), members, avail, []).stats.get(day(1))!.status, "all");
  assert.notEqual(computeRoom(room(), members, avail, []).stats.get(day(1))!.status, "all");
});

test("날짜만: 밤 루틴이 자정을 넘어도 다음 날은 되는 날이 아님 (전날 저녁이 일정으로 막혀도)", () => {
  const avail = ["a", "b", "c"].flatMap((user_id) => [
    { user_id, date: day(1), start_min: 1260, end_min: 1440 },
    { user_id, date: day(2), start_min: 0, end_min: 180 },
  ]);
  const off = room({ use_time: false });
  assert.equal(computeRoom(off, members, avail, []).stats.get(day(1))!.best, 3);
  assert.equal(computeRoom(off, members, avail, []).stats.get(day(2))!.best, 0);
  const ev = { id: "e", kind: "personal", title: null, date: day(1), start_min: 1200, end_min: 1440, repeat_days: null, repeat_until: null, exceptions: null } as EventRow;
  const busy = [{ user_id: "a", events: [ev], day_offs: [] }];
  const r = computeRoom(off, members, avail, busy);
  assert.equal(r.stats.get(day(1))!.best, 2);
  assert.equal(r.stats.get(day(2))!.best, 0);
});

test("하루 종일 가능으로 정한 날은 내 일정·종일 불가능을 무시하고, 다른 날은 그대로 뺌", () => {
  const avail = ["a", "b", "c"].flatMap((u) => [full(u, 1), full(u, 2)]);
  const ev = { id: "e", kind: "personal", title: null, date: day(1), start_min: 0, end_min: 1440, repeat_days: null, repeat_until: null, exceptions: null } as EventRow;
  const busy = [{ user_id: "a", events: [ev, { ...ev, id: "f", date: day(2) }], day_offs: [day(1)] }];
  for (const use_time of [true, false]) {
    const r = room({ use_time });
    assert.equal(computeRoom(r, members, avail, busy).stats.get(day(1))!.best, 2);
    const c = computeRoom(r, members, [...avail, { ...full("a", 1), kind: "start" }], busy);
    assert.equal(c.stats.get(day(1))!.best, 3);
    assert.equal(c.stats.get(day(2))!.best, 2);
  }
});

test("하루 종일 가능인 날도 후보를 [안 돼요]로 뺀 시간은 빠짐", () => {
  const avail: AvailRow[] = [{ user_id: "a", date: day(1), start_min: 0, end_min: 1140 }, { ...full("a", 1), kind: "start" }, full("b", 1), full("c", 1)];
  assert.equal(computeRoom(room(), members, avail, []).stats.get(day(1))!.best, 2);
});

test("정한 인원이 덜 차도 들어온 사람이 모두 응답하면 확정할 수 있음(ready), 전원(complete)은 아님", () => {
  const two = members.slice(0, 2);
  const at = (list: typeof members, capacity: number) => {
    const c = computeRoom(room({ capacity }), list, [], []);
    return [c.ready, c.complete];
  };
  assert.deepEqual(at(two, 5), [true, false]);
  assert.deepEqual(at(members, 3), [true, true]);
  assert.deepEqual(at([two[0], { ...two[1], submitted_at: null }], 5), [false, false]);
  assert.deepEqual(at([two[0]], 5), [false, false]);
});

test("참여·응답 문구: 응답은 들어온 사람 기준이고 빈자리는 응답 대기로 세지 않음", () => {
  assert.equal(peopleText(1, 1, 5), "참여 1/5명 · 응답 1/1명");
  assert.equal(peopleText(2, 1, 5), "참여 2/5명 · 응답 1/2명");
  assert.equal(peopleText(2, 2, 5), "참여 2/5명 · 응답 2/2명");
  assert.equal(peopleText(5, 5, 5), "참여 5/5명 · 응답 5/5명");
  assert.doesNotMatch(peopleText(0, 0, 5), /0\/0/);
  assert.deepEqual(waitingOf(2, 1, 5), { answer: 1, seats: 3 });
  assert.deepEqual(waitingOf(5, 5, 5), { answer: 0, seats: 0 });
});

test("달력에 쓰는 가능 인원은 정원 - 1이 아니라 실제로 되는 사람 수", () => {
  const five = ["a", "b", "c", "d", "e"].map((id) => guestMember("room", { id, nickname: id, joined_at: t, submitted_at: t }));
  const all = (n: number, ids: string) => [...ids].map((u) => full(u, n));
  const five5 = computeRoom(room({ capacity: 5 }), five, [...all(1, "abcde"), ...all(2, "abcd"), ...all(3, "abc")], []);
  assert.deepEqual([1, 2, 3].map((n) => [five5.stats.get(day(n))!.best, five5.stats.get(day(n))!.status]), [[5, "all"], [4, "minus1"], [3, "low"]]);
  assert.equal(five5.complete, true);
  // 정원 5명 중 2명만 들어온 방: 1명이 어려우면 4명이 아니라 1명
  const two = computeRoom(room({ capacity: 5 }), five.slice(0, 2), [...all(1, "ab"), ...all(2, "a")], []);
  assert.deepEqual([1, 2].map((n) => two.stats.get(day(n))!.best), [2, 1]);
  assert.deepEqual([two.complete, two.ready], [false, true]);
  // 최소 인원을 정하면 2명이 어려워도 최소 인원 이상
  assert.equal(computeRoom(room({ capacity: 5, min_members: 3 }), five, all(3, "abc"), []).stats.get(day(3))!.status, "enough");
});
