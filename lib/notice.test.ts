import assert from "node:assert/strict";
import { test } from "node:test";
import { noticeKinds, noticeRange, noticeText, noticeTime, type NoticeInput, type NoticeKind, type NoticeOptions } from "./notice";

const now = new Date("2027-01-10T12:00:00+09:00");
const base: NoticeInput = {
  room: { name: "저택의 비밀", capacity: 6, meet_mode: "online", playtime_min: 240, range_start: "2027-01-10", range_end: "2027-01-31", use_time: true, confirmed_date: null, confirmed_start: null, confirmed_at: null, ended_at: null, changed_from: null },
  joined: 6, answered: 4, info: null, inviteUrl: "https://moa.test/invite/CODE", roomUrl: "https://moa.test/rooms/ID", now,
};
const on = { info: true, moa: true, links: [] } satisfies NoticeOptions;
const room = (o: Partial<NoticeInput["room"]>, more: Partial<NoticeInput> = {}): NoticeInput => ({ ...base, ...more, room: { ...base.room, ...o } });
const fixed = { confirmed_date: "2027-01-16", confirmed_start: 1140, confirmed_at: "2027-01-09T00:00:00+09:00" };
const text = (k: NoticeKind, i: NoticeInput, o: NoticeOptions = on) => noticeText(k, i, o);

test("상태마다 가장 맞는 공지를 먼저 고름", () => {
  const at = (iso: string) => ({ now: new Date(iso) });
  assert.deepEqual(noticeKinds({ ...base, joined: 2 }), ["invite", "respond"]);
  assert.deepEqual(noticeKinds(base), ["respond", "invite"]);
  assert.deepEqual(noticeKinds(room(fixed)), ["confirmed", "remind"]);
  assert.deepEqual(noticeKinds(room({ ...fixed, changed_from: { date: "2027-01-15", start: null } })), ["changed", "confirmed", "remind"]);
  assert.deepEqual(noticeKinds(room(fixed, at("2027-01-15T09:00:00+09:00"))), ["remind", "confirmed"], "하루 전");
  assert.equal(noticeKinds(room({ ...fixed, confirmed_at: "2027-01-15T08:00:00+09:00" }, at("2027-01-15T09:00:00+09:00")))[0], "confirmed", "방금 정했으면 확정부터");
  assert.deepEqual(noticeKinds(room(fixed, at("2027-01-16T19:00:00+09:00"))), ["confirmed"], "시작했으면 리마인드 없음");
  assert.equal(noticeKinds(room({ ...fixed, use_time: false }, at("2027-01-16T23:00:00+09:00")))[0], "remind", "날짜만 정했으면 그날 내내");
  assert.deepEqual(noticeKinds(room({ ended_at: "x" })), []);
});
test("모집과 일정 등록: 초대 링크와 모임 링크를 구분", () => {
  assert.equal(text("invite", { ...base, joined: 1 }), "🌼 저택의 비밀 모임에 초대해요!\n\n🎮 온라인\n👥 모집 인원 6명\n⏳ 예상 소요 시간 4시간\n📅 일정 조율 기간 1월 10일 ~ 1월 31일\n\n참여할 수 있는 날짜와 시간을 등록해 주세요.\n\n🔗 MOA에서 참여하기\nhttps://moa.test/invite/CODE");
  const r = text("respond", base);
  assert.match(r, /현재 6명 중 4명이 일정을 등록했어요\.\n/); assert.match(r, /일정 등록하기\nhttps:\/\/moa\.test\/rooms\/ID$/); assert.ok(!r.includes("CODE"));
  assert.match(text("respond", { ...base, answered: 6 }), /6명이 모두 일정을 등록했어요/);
  assert.match(text("respond", room({ use_time: false })), /가능한 날짜를 입력해/);
});
test("확정: 온라인과 오프라인, 적지 않은 것은 빠짐", () => {
  assert.equal(text("confirmed", room(fixed)), "🌼 저택의 비밀 모임이 확정됐어요!\n\n📅 1월 16일 토요일\n🕖 오후 7시 ~ 오후 11시\n⏳ 예상 소요 시간 4시간\n👥 참여 인원 6명\n🎮 온라인\n\n🔗 MOA에서 모임 확인하기\nhttps://moa.test/rooms/ID");
  const off = text("confirmed", room({ ...fixed, meet_mode: "offline" }, { info: { place: "홍대 보드게임 카페", links: [], cost: "참가비 20,000원", bring: null, notice: null } }));
  assert.match(off, /🎮 오프라인\n📍 홍대 보드게임 카페\n💰 참가비 20,000원\n\n🔗/);
  assert.ok(!/undefined|null|준비물|\n\n\n/.test(off + text("confirmed", room({ ...fixed, meet_mode: null }))));
});
test("변경: 앞 일정을 알 때만, 시간 미정도 그대로", () => {
  const c = text("changed", room({ ...fixed, confirmed_date: "2027-01-17", confirmed_start: 1200, changed_from: { date: "2027-01-16", start: 1140 } }));
  assert.match(c, /기존 일정\n1월 16일 토요일 오후 7시\n\n바뀐 일정\n1월 17일 일요일 오후 8시 ~ 자정/);
  assert.match(text("changed", room({ ...fixed, use_time: false, confirmed_start: 0, changed_from: { date: "2027-01-16", start: null } })), /토요일 \(시간 미정\)\n\n바뀐 일정\n1월 16일 토요일 \(시간 미정\)/);
  assert.ok(!text("changed", room(fixed)).includes("기존 일정"));
});
test("리마인드: 오늘 · 내일 · N일, 한국 날짜 기준", () => {
  const at = (iso: string) => text("remind", room(fixed, { now: new Date(iso) })).split("\n")[0];
  assert.equal(at("2027-01-15T00:30:00+09:00"), "🌼 내일은 저택의 비밀 모임 날이에요!");
  assert.equal(at("2027-01-15T15:30:00Z"), "🌼 오늘은 저택의 비밀 모임 날이에요!");
  assert.equal(at("2027-01-13T09:00:00+09:00"), "🌼 저택의 비밀 모임이 3일 남았어요!");
});
test("시각: 자정 넘김, 정오와 자정, 30분, 시간 미정", () => {
  assert.equal(noticeRange(1320, 240), "오후 10시 ~ 다음 날 오전 2시");
  assert.equal(noticeRange(1200, 240), "오후 8시 ~ 자정");
  assert.deepEqual([0, 30, 690, 720, 750, 1170].map(noticeTime), ["오전 0시", "오전 0시 30분", "오전 11시 30분", "낮 12시", "낮 12시 30분", "오후 7시 30분"]);
  const t = text("confirmed", room({ ...fixed, use_time: false, confirmed_start: 0 }));
  assert.match(t, /시작 시간은 아직 정하지 않았어요/); assert.ok(!/오전|오후|소요 시간/.test(t));
});
test("외부 링크는 고른 것만, 안내와 MOA 링크는 끌 수 있음", () => {
  const info = { place: "디스코드", links: [{ url: "https://discord.gg/secret", name: null }], cost: null, bring: "마이크", notice: "10분 전까지 와 주세요." };
  const i = room(fixed, { info });
  assert.ok(!text("confirmed", i).includes("discord.gg")); assert.match(text("confirmed", i), /🎒 준비물\n마이크\n\n📢 10분 전까지/);
  assert.match(text("confirmed", i, { ...on, links: info.links }), /디스코드 입장: https:\/\/discord\.gg\/secret/);
  const bare = text("confirmed", i, { info: false, moa: false, links: [] });
  assert.ok(!/마이크|10분|📍|https/.test(bare));
});
