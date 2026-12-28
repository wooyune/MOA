import assert from "node:assert/strict";
import { test } from "node:test";
import { guestMember } from "./roomGuests";
import type { RoomRow } from "./room";
import { askable, cleanLink, copyOptions, episodeStatus, freeName, groupPeople, groupRooms, roomTeams, recheckWhen, sameGroup, type Recheck } from "./roomCare";
import { addDays, today } from "./time";

const who = (id: string, guest = false, submitted: string | null = "x") => ({ ...guestMember("r", { id, nickname: id, joined_at: "", submitted_at: submitted }), guest });
const d = addDays(today(), 3);
const ask = (o: Partial<Recheck>): Recheck => ({ id: "q", user_id: "b", guest_id: null, date: d, start_min: 1140, playtime_min: 240, status: "pending", created_at: "", ...o });
const room = { id: "r", name: "금요팟", game: "크툴루", host_id: "a", playtime_min: 240, use_time: true, meet_mode: "online", capacity: 4, min_members: 3, pref_start: null, pref_end: null } as RoomRow;

test("재조율: 이미 답을 기다리거나 같은 시간을 물은 사람, 응답 전인 사람, 방장은 빼고 물음", () => {
  const all = [who("a"), who("b"), who("c", true), who("e", false, null)], cant = ["a", "b", "c", "e"];
  const ids = (asked: Recheck[]) => askable(room, all, asked, d, 1140, cant).map((m) => m.user_id);
  assert.deepEqual(ids([]), ["b", "c"]);
  assert.deepEqual(ids([ask({ date: addDays(d, 1) })]), ["c"]);
  assert.deepEqual(ids([ask({ status: "no" }), ask({ user_id: null, guest_id: "c", status: "other" })]), []);
  assert.deepEqual(ids([ask({ status: "closed" }), ask({ status: "no", start_min: 600 })]), ["b", "c"]);
  assert.deepEqual(ids([ask({ date: addDays(today(), -1) })]), ["b", "c"], "지난 요청은 막지 않음");
});
test("요청 시간 글: 자정 넘김과 날짜만", () => {
  assert.match(recheckWhen(ask({ start_min: 1320 })), /22:00~다음날 02:00$/);
  assert.match(recheckWhen(ask({ start_min: 0, playtime_min: 1440 })), /\)$/);
});
test("링크: https를 붙이고 웹 주소가 아니면 거절", () => {
  assert.equal(cleanLink(" discord.gg/abc "), "https://discord.gg/abc");
  assert.equal(cleanLink("http://a.test:80/x"), "http://a.test:80/x");
  assert.equal(cleanLink("a.test:8080/x"), "https://a.test:8080/x");
  for (const x of ["", "그냥 글", "javascript:alert(1)", "ftp://a.test/x", "abc", "a b.test"]) assert.equal(cleanLink(x), null, x);
});
test("설정 복사: 링크와 공지, 날짜는 가져오지 않음", () => {
  const o = copyOptions(room, 3, { place: "홍대", link: "https://a.test", cost: null, bring: null, notice: "비밀" });
  assert.deepEqual([o.name, o.play, o.capacity, o.min, o.mode, o.time], ["금요팟", 240, 4, 3, "online", true]);
  assert.ok(!JSON.stringify(o).includes("a.test") && !JSON.stringify(o).includes("비밀") && !("start" in o));
  assert.equal(copyOptions({ ...room, name: "크툴루" }, 3, null).info, undefined);
});
test("그룹: 게스트는 이름만, 회원이 모두 있던 방만 셈, 이름이 겹치면 숫자", () => {
  const people = groupPeople([who("a"), who("b"), who("c", true)], "a", () => "z");
  assert.deepEqual(people.map((p) => p.id), ["b", "local:z"]);
  const rooms = [[who("a"), who("b")], [who("a"), who("e")]].map((room_members) => ({ room_members }));
  assert.equal(groupRooms({ people }, rooms).length, 1);
  assert.equal(groupRooms({ people: [people[1]] }, rooms).length, 0);
  const saved = [{ name: "금요팟", people }];
  assert.equal(sameGroup(saved, [people[0]]), saved[0]);
  assert.equal(sameGroup(saved, [people[1]]), undefined);
  assert.equal(freeName(saved, "금요팟"), "금요팟 2");
  assert.equal(freeName(saved, " "), "내 그룹");
});
test("회차 상태", () => {
  assert.deepEqual([{ ended_at: "x", confirmed_date: d }, { ended_at: null, confirmed_date: d }, { ended_at: null, confirmed_date: null }].map(episodeStatus), ["완료", "확정", "조율 중"]);
});
test("자주 함께한 조합: 게스트와 둘뿐인 방은 빼고 두 번부터", () => {
  const room = (...ids: string[]) => ({ room_members: [who("a"), ...ids.map((i) => who(i))] });
  const got = roomTeams([room("b", "c"), room("c", "b"), room("b"), room("b"), room("d", "e"), { room_members: [who("a"), who("b"), who("c"), who("g", true)] }], "a");
  assert.deepEqual(got.map((x) => x.n), [3]);
});
