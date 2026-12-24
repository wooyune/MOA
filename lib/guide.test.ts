import assert from "node:assert/strict";
import { test } from "node:test";
import { HELP, helpOf, searchHelp } from "./guide";

test("모든 도움말에 질문·설명·갈 곳이 있고 id가 겹치지 않음", () => {
  assert.equal(new Set(HELP.map((h) => h.id)).size, HELP.length);
  for (const h of HELP) {
    assert.ok(h.q && h.steps.length >= 1 && h.steps.length <= 4, h.id);
    assert.match(h.go.href, /^\//);
  }
});
test("찾기는 띄어쓰기와 대소문자를 무시하고 설명 글도 봄", () => {
  assert.ok(searchHelp("여러날", null).some((h) => h.id === "days"));
  assert.ok(searchHelp("테스트 알림", null).some((h) => h.id === "push"));
  assert.deepEqual(searchHelp("zzz", null), []);
  assert.deepEqual(searchHelp("  ", null), [...HELP]);
  assert.ok(searchHelp("", "기록").length > 0 && searchHelp("", "기록").every((h) => h.group === "기록"));
});
test("주소의 #가 도움말 이름이 아니면 아무것도 펼치지 않음", () => {
  assert.equal(helpOf("days")?.id, "days");
  for (const x of ["", "zzz", "toString"]) assert.equal(helpOf(x), null);
});
