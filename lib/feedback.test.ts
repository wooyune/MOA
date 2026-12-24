import assert from "node:assert/strict";
import { test } from "node:test";
import { bodyLength, dropDraft, loadDraft, saveDraft, screenOf, screenParam } from "./feedback";

test("보던 화면을 정해진 이름으로만 바꿈", () => {
  const want = { "/": "home", "/rooms": "room", "/rooms/abc-123": "room", "/records/x": "records", "/friends": "friends", "/notifications": "notifications", "/me": "account", "/help": "unknown", "/feedback": "unknown", "/zzz": "unknown" };
  for (const [path, s] of Object.entries(want)) assert.equal(screenOf(path), s, path);
  assert.equal(screenParam("avail"), "avail");
  for (const odd of [null, "", "zzz", "constructor"]) assert.equal(screenParam(odd), "unknown");
});

test("글자 수는 서버처럼 앞뒤 빈칸을 빼고 셈", () => {
  assert.equal(bodyLength("  네글자야 \n"), 4);
  assert.equal(bodyLength("👍👍👍"), 3);
});

test("쓰던 내용은 쓴 사람에게만 돌려줌", () => {
  const box = new Map<string, string>();
  const real = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } });
  try {
    const d = { kind: "pain", screen: "room", body: "쓰던 글", reply: false } as const;
    saveDraft("a", d);
    assert.deepEqual(loadDraft("a"), d);
    assert.equal(loadDraft("b"), null);
    saveDraft("a", { ...d, body: " " });
    assert.equal(box.size, 0, "빈 내용은 남기지 않음");
    box.set("moa:feedback", "{깨짐");
    assert.equal(loadDraft("a"), null);
    box.set("moa:feedback", JSON.stringify({ uid: "a", kind: "zzz", screen: "zzz", body: "글", reply: 1 }));
    assert.deepEqual(loadDraft("a"), { kind: "bug", screen: "unknown", body: "글", reply: true });
    dropDraft();
    assert.equal(box.size, 0);
  } finally {
    if (real) Object.defineProperty(globalThis, "sessionStorage", real);
    else delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
  }
});
