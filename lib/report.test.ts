import assert from "node:assert/strict";
import { test } from "node:test";
import { failCode, reportFail } from "./report";

const SECRET = "비밀 일정 fake@user.test https://x.test/invite/abcd1234 eyJhbGciOi";

test("오류를 정해진 코드로만 나눔", () => {
  assert.equal(failCode({ message: "TypeError: Failed to fetch", code: "" }), "network");
  assert.equal(failCode(new TypeError("fetch failed")), "network");
  assert.equal(failCode({ name: "AuthRetryableFetchError", status: 0 }), "network");
  assert.equal(failCode({ code: "PGRST301" }), "auth");
  assert.equal(failCode({ code: "42501" }), "denied");
  assert.equal(failCode({ code: "P0409" }), "conflict");
  assert.equal(failCode({ code: "P0001", message: "모두 응답하면 확정할 수 있어요" }), "rejected");
  assert.equal(failCode({ status: 410 }), "unknown");
  assert.equal(failCode({ status: 404 }), "missing");
  assert.equal(failCode({ code: "XX000" }), "server");
  for (const odd of [null, undefined, "x", 3, {}]) assert.equal(failCode(odd), "unknown");
});

test("원문은 남기지 않고, 같은 실패는 한 번만", () => {
  const out: unknown[][] = [];
  const real = console.error;
  console.error = (...a: unknown[]) => void out.push(a);
  try {
    const e = { code: "XX000", message: SECRET, details: SECRET, hint: SECRET };
    assert.equal(reportFail("event", "save", e, 0), true);
    assert.equal(reportFail("room", "save", e, 60_000), false); // 같은 오류를 바깥에서 또 잡음
    assert.equal(reportFail("event", "save", { ...e }, 5_000), false); // 바로 이어진 같은 실패
    assert.equal(reportFail("event", "save", { ...e }, 20_000), true); // 나중에 다시 실패
    assert.equal(reportFail("home", "load", new Error(SECRET), 20_000), true);
  } finally {
    console.error = real;
  }
  assert.deepEqual(out, [["[moa]", "event", "save", "server"], ["[moa]", "event", "save", "server"], ["[moa]", "home", "load", "unknown"]]);
});
