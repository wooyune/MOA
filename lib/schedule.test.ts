import assert from "node:assert/strict";
import { test } from "node:test";
import { busyMap, elapsedLabel, isNavyMeeting, lengthOf, marksOn, occupiedOn, periodDraft, periodLines, segmentsOn, untimedOn, weekCellItems, withMeetingCategories, type EventRow } from "./schedule";
import { addDays } from "./time";

const D = "2026-12-23";
const ev = (id: string, start: number, patch: Partial<EventRow> = {}): EventRow => ({ id, kind: "personal", title: id, date: D, start_min: start, end_min: start + 60, repeat_days: null, repeat_until: null, exceptions: null, ...patch });
const ids = (events: EventRow[]) => {
  const { items, more } = weekCellItems(events, D);
  return [items.map((i) => i.event.id).join(), more];
};

test("주 보기: 시간 없는 내 일정도 맨 위에 보임", () => {
  assert.deepEqual(ids([ev("회의", 600), ev("생일", 0, { all_day: true, end_min: 1440 })]), ["생일,회의", 0]);
});

test("주 보기: 확정 모임은 +N 뒤로 숨지 않고 시간순 자리를 지킴", () => {
  assert.deepEqual(ids([ev("a", 600), ev("b", 700), ev("모임", 1260, { kind: "meeting" })]), ["a,모임", 1]);
  const m = [1, 2, 3].map((n) => ev(`모임${n}`, 600 + n * 60, { kind: "meeting" }));
  assert.deepEqual(ids([ev("a", 0), ...m]), ["모임1,모임2,모임3", 1]);
});

test("확정 모임: 카테고리를 고른 방만 그 색, 나머지는 남색. 개인 일정은 그대로", () => {
  const meet = (id: string, room: string | null) => ev(id, 1200, { kind: "meeting", meeting_room_id: room });
  const out = withMeetingCategories(
    [meet("머미", "r1"), meet("회색", "r2"), meet("안고름", "r3"), meet("방없음", null), ev("내일정", 600, { category_id: "c9", color: "blue" })],
    [
      { room_id: "r1", category: { id: "c1", color: "red" } },
      { room_id: "r2", category: { id: "c2", color: null } },
    ],
  );
  assert.deepEqual(out.map((e) => [e.color ?? null, isNavyMeeting(e)]), [["red", false], [null, false], [null, true], [null, true], ["blue", false]]);
  assert.ok(out.slice(0, 4).every((e) => e.kind === "meeting"));
});

// ── 달력 표시(marksOn)와 실제 시간 점유(segmentsOn·occupiedOn·busyMap)는 역할이 다름 ──
const on = (e: EventRow, d: string) => marksOn([e], d).length;
/** 그날 실제로 막힌 시간 (칸 지도 기준) */
const taken = (e: EventRow, d: string) => busyMap(addDays(d, -2), 5, [e], []).segmentsOn(d).map((x) => `${x.start / 60}-${x.end / 60}`).join();

for (const [name, date, start, end, next] of [
  ["23시~다음 날 2시", D, 23, 26, "0-2"],
  ["11시~다음 날 2시", D, 11, 26, "0-2"],
  ["주말 넘김", "2026-07-18", 22, 25, "0-1"],
  ["월말 넘김", "2026-07-31", 23, 26, "0-2"],
  ["연말 넘김", "2026-12-31", 23, 26, "0-2"],
] as const)
  test(`자정 넘김 (${name}): 색은 시작 날짜에만, 다음 날 시간은 그대로 막힘`, () => {
    for (const kind of ["personal", "meeting"] as const) {
      const e = ev("밤", start * 60, { date, end_min: end * 60, kind });
      const n = addDays(date, 1);
      assert.equal(on(e, date), 1);
      assert.equal(on(e, n), 0);
      assert.equal(weekCellItems([e], n).items.length, 0);
      const [seg] = segmentsOn([e], n);
      assert.equal(seg.continued, true); // 다음 날 시간표·상세에는 이어지는 일정으로 남음
      assert.equal(taken(e, date), `${start}-24`);
      assert.equal(taken(e, n), next);
      assert.equal(occupiedOn([e], n)[0].to, (end - 24) * 60);
      assert.equal(e.end_min, end * 60); // 원본은 그대로
    }
  });

test("자정 정각에 끝나면 다음 날에는 아무것도 없음", () => {
  const e = ev("끝", 20 * 60, { end_min: 1440 });
  const n = addDays(D, 1);
  assert.deepEqual([on(e, D), on(e, n), segmentsOn([e], n).length, taken(e, n)], [1, 0, 0, ""]);
});

test("자정 넘는 반복: 회차마다 시작 날짜에만 색, 다음 날 새벽은 막힘", () => {
  const e = ev("합주", 23 * 60, { date: "2026-12-21", end_min: 26 * 60, repeat_days: [1, 4], exceptions: ["2026-12-28"] }); // 월·목
  const days = Array.from({ length: 10 }, (_, i) => addDays("2026-12-21", i));
  assert.deepEqual(days.filter((d) => on(e, d)), ["2026-12-21", "2026-12-24"]);
  assert.deepEqual(days.filter((d) => segmentsOn([e], d).some((s) => s.continued)), ["2026-12-22", "2026-12-25"]);
  assert.equal(taken(e, "2026-12-25"), "0-2");
});

test("다음 날 따로 시작하는 일정은 그 색만 한 번 셈", () => {
  const n = addDays(D, 1);
  const list = [ev("밤", 23 * 60, { end_min: 26 * 60, color: "red" }), ev("점심", 720, { date: n, color: "blue" })];
  assert.deepEqual(marksOn(list, n).map((e) => e.color), ["blue"]);
  assert.equal(segmentsOn(list, n).length, 2);
});

test("시간 있는 기간: 색은 시작 날짜에만, 매일 실제 시간대로 막힘, 연결선 없음", () => {
  const e = ev("출장", 0, { ...periodDraft("2026-07-17", "2026-07-20", { start: 14 * 60, end: 18 * 60 })! });
  const days = ["2026-07-16", "2026-07-17", "2026-07-18", "2026-07-19", "2026-07-20", "2026-07-21"];
  assert.deepEqual(days.map((d) => on(e, d)), [0, 1, 0, 0, 0, 0]);
  assert.deepEqual(days.map((d) => taken(e, d)), ["", "14-24", "0-24", "0-24", "0-18", ""]);
  assert.equal(periodLines([e], "2026-07-12").length, 0);
  assert.equal(elapsedLabel(lengthOf(e)), "총 3일 4시간");
});

test("시간 없는 기간: 전체 기간에 색과 연결선, 모임을 막을지는 고른 대로", () => {
  const e = ev("여행", 0, { ...periodDraft("2026-07-31", "2026-08-02", null)!, blocks_day: false });
  const days = ["2026-07-30", "2026-07-31", "2026-08-01", "2026-08-02", "2026-08-03"];
  assert.deepEqual(days.map((d) => on(e, d)), [0, 1, 1, 1, 0]);
  assert.deepEqual(days.map((d) => untimedOn([e], d).length), [0, 1, 1, 1, 0]);
  assert.deepEqual(days.map((d) => taken(e, d)), ["", "", "", "", ""]);
  assert.deepEqual(days.map((d) => taken({ ...e, blocks_day: true }, d)), ["", "0-24", "0-24", "0-24", ""]);
  // 7.26(일)~8.1(토) 주에서 시작하고 다음 주로 이어짐
  assert.deepEqual(periodLines([e], "2026-07-26").map(({ from, to, starts, ends }) => ({ from, to, starts, ends })), [{ from: 5, to: 6, starts: true, ends: false }]);
  assert.deepEqual(periodLines([e], "2026-08-02").map(({ from, to, starts, ends }) => ({ from, to, starts, ends })), [{ from: 0, to: 0, starts: false, ends: true }]);
});

test("걸리는 시간은 며칠에 걸쳤는지가 아니라 실제 길이로", () => {
  const six = periodDraft(D, addDays(D, 1), { start: 20 * 60, end: 2 * 60 })!;
  assert.deepEqual([six.start_min, six.end_min, six.period_end_min], [1200, 1560, null]); // 24시간 안이면 지금과 같은 하루 일정
  assert.equal(elapsedLabel(six.end_min - six.start_min), "총 6시간");
});
