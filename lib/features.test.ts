import assert from "node:assert/strict";
import { test } from "node:test";
import { createFeatures, NO_FEATURES, parseFeatures } from "./features";

const tick = () => new Promise((r) => setTimeout(r, 0));

test("못 읽거나 모양이 다르면 모두 꺼짐", () => {
  for (const v of [null, undefined, "x", {}, { keys: "news" }]) assert.deepEqual(parseFeatures(v), NO_FEATURES);
});

test("모르는 이름은 버림", () => {
  assert.deepEqual(parseFeatures({ keys: ["news", "zzz", 3], news: 2 }), { keys: ["news"], news: 2 });
  for (const news of [-1, 1.5, "3", null]) assert.equal(parseFeatures({ keys: ["news"], news }).news, 0);
});

test("앞사람 답이 늦게 와도 다음 사람에게 보이지 않음", async () => {
  const answers: ((v: unknown) => void)[] = [];
  const f = createFeatures(() => new Promise((r) => answers.push(r)));
  void f.load();
  f.clear();
  void f.load(); // 다음 사람은 앞사람 요청을 기다리지 않고 바로 자기 것을 물음
  assert.equal(answers.length, 2);
  answers[0]({ keys: ["news"] });
  await tick();
  assert.deepEqual(f.get(), NO_FEATURES);
  answers[1]({ keys: ["feedback"] });
  await tick();
  assert.deepEqual(f.get().keys, ["feedback"]);
  f.clear();
  assert.deepEqual(f.get(), NO_FEATURES);
});

test("10분에 한 번만 다시 묻고, reload는 바로 물음", async () => {
  let asked = 0, now = 0;
  const f = createFeatures(async () => (asked++, { keys: ["news"] }), () => now);
  await Promise.all([f.load(), f.load()]);
  assert.equal(asked, 1);
  now = 9 * 60e3;
  await f.load();
  assert.equal(asked, 1);
  await f.load(true);
  assert.equal(asked, 2);
  now += 10 * 60e3;
  await f.load();
  assert.equal(asked, 3);
});

test("함수가 없거나 끊겨도 오류를 던지지 않고, 같은 사람이 보던 것은 그대로. 1분 뒤 다시 물음", async () => {
  let down = true, now = 0, asked = 0;
  const f = createFeatures(async () => {
    asked++;
    if (down) throw { code: "PGRST202" };
    return { keys: ["news"] };
  }, () => now);
  await f.load();
  assert.deepEqual(f.get(), NO_FEATURES);
  await f.load();
  assert.equal(asked, 1);
  down = false;
  now = 60e3;
  await f.load();
  assert.deepEqual(f.get().keys, ["news"]);
  down = true;
  await f.load(true);
  assert.deepEqual(f.get().keys, ["news"]);
});
