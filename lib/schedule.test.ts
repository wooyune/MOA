import assert from "node:assert/strict";
import { test } from "node:test";
import { weekCellItems, type EventRow } from "./schedule";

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
