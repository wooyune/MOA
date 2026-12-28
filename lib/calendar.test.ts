import assert from "node:assert/strict";
import { test } from "node:test";
import { fromEvent, fromRoom, googleUrl, icsName, icsText } from "./calendar";
import type { EventRow } from "./schedule";

const NOW = new Date("2026-12-28T03:04:05Z");
const room = { id: "r1", name: "금요일 TRPG", game: "크툴루의 부름", confirmed_date: "2026-12-31", confirmed_start: 1320, playtime_min: 240, confirmed_at: "2026-12-28T00:00:00Z" };
const ev = (o: Partial<EventRow>): EventRow => ({ id: "e1", kind: "personal", title: "약속", date: "2026-12-30", start_min: 600, end_min: 720, repeat_days: null, repeat_until: null, exceptions: null, ...o });
const lines = (s: string) => s.replace(/\r\n /g, "").split("\r\n");
const dates = (u: string) => new URL(u).searchParams.get("dates");

test("자정과 해를 넘기는 모임: 시작과 끝이 한국 시각 그대로", () => {
  const e = fromRoom(room, false, { place: "홍대, 2층", note: "주사위; 필기구\n간식" });
  // 12/31 22:00 ~ 1/1 02:00 KST
  assert.equal(dates(googleUrl(e)), "20261231T130000Z/20261231T170000Z");
  const l = lines(icsText(e, NOW));
  assert.ok(l.includes("DTSTART:20261231T130000Z") && l.includes("DTEND:20261231T170000Z") && l.includes("UID:room-r1@moa") && l.includes("DTSTAMP:20261228T030405Z"));
  assert.ok(l.includes("LOCATION:홍대\\, 2층") && l.includes("DESCRIPTION:주사위\\; 필기구\\n간식"));
  assert.equal(dates(googleUrl(fromRoom({ ...room, confirmed_start: 60 }, false))), "20261230T160000Z/20261230T200000Z", "새벽 시작은 UTC로 전날");
});
test("시간 미정 모임과 종일 일정은 끝 날짜가 다음 날", () => {
  assert.equal(dates(googleUrl(fromRoom(room, true))), "20261231/20270101");
  const l = lines(icsText(fromEvent(ev({ all_day: true, start_min: 0, end_min: 1440 })), NOW));
  assert.ok(l.includes("DTSTART;VALUE=DATE:20261230") && l.includes("DTEND;VALUE=DATE:20261231"));
});
test("기간 일정: 시간이 있으면 마지막 시각까지, 없으면 마지막 날까지 일정 하나", () => {
  assert.equal(dates(googleUrl(fromEvent(ev({ start_min: 840, end_min: 1440, period_end_min: 3 * 1440 + 1080 })))), "20261230T050000Z/20270102T090000Z");
  const all = fromEvent(ev({ all_day: true, start_min: 0, end_min: 1440, period_end_min: 4 * 1440 }));
  assert.equal(dates(googleUrl(all)), "20261230/20270103");
  assert.equal(icsText(all).match(/BEGIN:VEVENT/g)?.length, 1);
});
test("반복 일정: 첫 회차로 맞추고 요일·종료일·빠진 날을 넣음", () => {
  const e = fromEvent(ev({ date: "2026-12-28", start_min: 1380, end_min: 1500, repeat_days: [3, 5], repeat_until: "2027-01-31", exceptions: ["2027-01-01"] }));
  const l = lines(icsText(e, NOW));
  assert.ok(l.includes("DTSTART;TZID=Asia/Seoul:20261230T230000") && l.includes("DTEND;TZID=Asia/Seoul:20261231T010000"));
  assert.ok(l.includes("RRULE:FREQ=WEEKLY;BYDAY=WE,FR;UNTIL=20270131T145900Z") && l.includes("EXDATE;TZID=Asia/Seoul:20270101T230000") && l.includes("TZID:Asia/Seoul"));
  assert.equal(new URL(googleUrl(e)).searchParams.get("recur"), "RRULE:FREQ=WEEKLY;BYDAY=WE,FR;UNTIL=20270131T145900Z");
});
test("긴 한글 제목도 한 줄 75바이트를 넘지 않고 그대로 돌아옴, 메모는 켤 때만", () => {
  const title = "아주 긴 제목 ".repeat(20), raw = icsText({ ...fromEvent(ev({ memo: "비밀 메모" })), title }, NOW);
  for (const x of raw.split("\r\n")) assert.ok(new TextEncoder().encode(x).length <= 75, x);
  assert.ok(lines(raw).includes(`SUMMARY:${title}`));
  assert.ok(!raw.includes("비밀") && !decodeURIComponent(googleUrl(fromEvent(ev({ memo: "비밀 메모" })))).includes("비밀"));
  assert.equal(fromEvent(ev({ memo: "비밀 메모" }), true).note, "비밀 메모");
});
test("파일 이름에 못 쓰는 글자를 뺌", () => {
  assert.equal(icsName("a/b:c?"), "a b c.ics");
  assert.equal(icsName("///"), "MOA 일정.ics");
});
