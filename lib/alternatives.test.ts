import assert from "node:assert/strict";
import { test } from "node:test";
import { alternatives } from "./alternatives";
import { computeRoom } from "./room";
import { guestMember } from "./roomGuests";
import type { RoomWithMembers } from "./rooms";
import { addDays, today } from "./time";

test("응답 완료 후에만 대안을 계산하고 원본 시간과 방 설정은 보존한다", () => {
  const date = addDays(today(), 1);
  const members = ["a", "b", "c"].map((id) => guestMember("room", { id, nickname: id, joined_at: date, submitted_at: date }));
  const room = {
    id: "room", room_members: members, capacity: 3, min_members: null, playtime_min: 120,
    range_start: date, range_end: date, pref_start: 1140, pref_end: 1440,
  } as RoomWithMembers;
  const avail = members.flatMap(({ user_id }) => [
    { user_id, date, start_min: 600, end_min: 720 },
    { user_id, date, start_min: 1140, end_min: user_id === "c" ? 1230 : 1260 },
  ]);
  const preview = () => alternatives(room, computeRoom(room, members, avail, []), avail, []);
  const result = preview();
  assert.deepEqual(result?.flexible.map(d => d.start), [600]);
  assert.deepEqual(result?.shorter.map(d => d.start), [1140]);
  assert.deepEqual(result?.fewer.map(d => d.best), [2]);
  assert.equal(room.playtime_min, 120);
  assert.equal(room.pref_start, 1140);
  assert.equal(avail[5].end_min, 1230);
  members[2].submitted_at = null;
  assert.equal(preview(), null);
  members[2].submitted_at = date;
  avail[5].end_min = 1260;
  assert.equal(preview(), null);
});

test("정한 인원이 덜 차도 들어온 사람 기준으로 대안을 계산한다", () => {
  const date = addDays(today(), 1);
  const members = ["a", "b", "c"].map((id) => guestMember("room", { id, nickname: id, joined_at: date, submitted_at: date }));
  const room = {
    id: "room", room_members: members, capacity: 5, min_members: null, playtime_min: 120,
    range_start: date, range_end: date, pref_start: 1140, pref_end: 1440,
  } as RoomWithMembers;
  const avail = members.map(({ user_id }) => ({ user_id, date, start_min: 600, end_min: 720 }));
  assert.deepEqual(alternatives(room, computeRoom(room, members, avail, []), avail, [])?.flexible.map((d) => d.start), [600]);
  const ok = members.map(({ user_id }) => ({ user_id, date, start_min: 1140, end_min: 1260 }));
  assert.equal(alternatives(room, computeRoom(room, members, ok, []), ok, []), null);
});
