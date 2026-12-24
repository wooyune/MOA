import assert from "node:assert/strict";
import { test } from "node:test";
import { kstDay, pingKey, shouldPing } from "./dayPing";

test("한국 자정에 날짜가 바뀜", () => {
  assert.equal(kstDay(new Date("2026-12-31T14:59:59Z")), "2026-12-31");
  assert.equal(kstDay(new Date("2026-12-31T15:00:00Z")), "2027-01-01");
});

test("같은 날은 한 번, 날짜·계정·배치가 바뀌면 다시", () => {
  const now = new Date("2026-12-24T14:00:00Z");
  const last = pingKey("a", "2026-12-24", false);
  assert.equal(shouldPing(null, "a", now, false), true);
  assert.equal(shouldPing(last, "a", now, false), false);
  assert.equal(shouldPing(last, "a", new Date("2026-12-24T14:59:59Z"), false), false);
  assert.equal(shouldPing(last, "a", new Date("2026-12-24T15:00:00Z"), false), true);
  assert.equal(shouldPing(last, "b", now, false), true);
  assert.equal(shouldPing(last, "a", now, true), true);
});
