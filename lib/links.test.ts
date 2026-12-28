import assert from "node:assert/strict";
import { test } from "node:test";
import { externalLinks, linkHost, linkLabel, linkNameOf, moveItem, readLink, serviceOf } from "./links";

test("서비스 자동 인식: 호스트 이름이 정확할 때만", () => {
  const want: Record<string, string> = {
    "https://discord.gg/abc": "디스코드 입장", "https://discord.com/invite/abc": "디스코드 입장", "https://ptb.discord.com/channels/1/2": "디스코드 입장",
    "https://open.kakao.com/o/abc": "오픈채팅 참여", "https://ccfolia.com/rooms/abc": "코코포리아 입장", "https://app.roll20.net/join/1/x": "Roll20 입장",
    "https://drive.google.com/drive/folders/x": "자료 열기", "https://docs.google.com/document/d/x": "문서 열기",
    "https://map.naver.com/p/entry/place/1": "네이버 지도 열기", "https://m.place.naver.com/place/1": "네이버 지도 열기", "https://place.map.kakao.com/1": "카카오맵 열기",
  };
  for (const [url, label] of Object.entries(want)) assert.equal(linkLabel({ url, name: null }), label, url);
  for (const url of ["https://naver.me/x", "https://kko.to/x", "https://kko.kakao.com/x", "https://discord.com.evil.test/x", "https://evildiscord.com/x", "https://evil.test/discord.gg", "https://kakao.com/x"]) assert.equal(serviceOf(url).service, null, url);
  assert.equal(linkLabel({ url: "https://naver.me/x", name: "매장 지도" }), "매장 지도");
  assert.equal(linkHost({ url: "https://www.example.com/very/long?x=1" }), "example.com");
});
test("주소 다듬기: https를 붙이고, 웹 주소가 아니면 거절", () => {
  assert.equal(readLink(" discord.gg/abc ").url, "https://discord.gg/abc");
  assert.equal(readLink("http://discord.gg/abc").url, "https://discord.gg/abc");
  assert.equal(readLink("http://a.test:81/x").url, "http://a.test:81/x");
  assert.equal(readLink("a.test:8080/x").url, "https://a.test:8080/x");
  assert.equal(readLink("HTTPS://A.Test/가").url, "https://a.test/%EA%B0%80");
  assert.match(readLink("https://한글.com/x").url!, /^https:\/\/xn--/);
  for (const x of ["", "그냥 글", "javascript:alert(1)", "data:text/html,x", "ftp://a.test/x", "discord", "a b.test", "https://me:pw@a.test/", "https://a.test@evil.test/", "http://127.0.0.1/x", "http://2130706433/", "http://localhost:3000"]) assert.match(readLink(x).error ?? "", /웹 주소/, x);
});
test("비밀 주소와 같은 주소, 너무 긴 주소는 거절", () => {
  for (const x of ["https://discord.com/api/webhooks/1/x", "discordapp.com/api/v10/webhooks/1/x", "https://discord.com/./api/webhooks/1/x", "https://discord.com//api/webhooks/1", "https://discord.com/%61pi/webhooks/1/x", "https://canary.discord.com/API/webhooks/1", "https://hooks.slack.com/services/x", "https://api.telegram.org/bot1:x", "https://a.test/#access_token=x"]) assert.match(readLink(x).error ?? "", /비밀 주소/, x);
  assert.match(readLink("http://a.test/x/", [{ url: "https://a.test/x", name: null }]).error ?? "", /이미/);
  assert.match(readLink("https://a.test/" + "x".repeat(500)).error ?? "", /길어요/);
});
test("이름과 순서", () => {
  const u = "https://discord.gg/abc";
  assert.deepEqual([linkNameOf(" 대기실\u202e ", u), linkNameOf("디스코드 입장", u), linkNameOf(" ", u)], ["대기실", null, null]);
  assert.deepEqual([moveItem([1, 2, 3], 2, 0), moveItem([1, 2, 3], 0, 1), moveItem([1, 2], 0, -1)], [[3, 1, 2], [2, 1, 3], [1, 2]]);
});
test("글 속의 다른 사이트 주소만 찾고, 우리 모임 링크는 뺌", () => {
  const own = "moa-nine-mu.vercel.app", find = (t: string) => externalLinks(t, own);
  assert.deepEqual(find(`🔗 모임 확인하기\nhttps://${own}/rooms/1 그리고 ${own}/invite/x, https://${own}에서 봐요. HTTPS://MOA-NINE-MU.vercel.app/`), []);
  assert.deepEqual(find("준비물은 https://a.test/x?y=1 를 봐요. 다시 https://a.test/x?y=1!"), ["https://a.test/x?y=1"]);
  assert.deepEqual(find("(discord.gg/abc) naver.me/xyz, www.example.test 와 discord://join"), ["discord.gg/abc", "naver.me/xyz", "www.example.test", "discord://join"]);
  assert.deepEqual(find("discord.gg에서 만나요"), ["discord.gg"]);
  for (const x of [`https://${own}.evil.test/`, `https://${own}@evil.test/`, `https://${own}:x@evil.test/`, `https://evil.test/${own}`]) assert.deepEqual(find(x), [x]);
  for (const x of ["12.31 오후 7시", "시트.pdf와 sheet.docx", "me@example.com", "first.last@example.com", "3.5시간 / 1.5만원", "2번 채널...", "10,000원"]) assert.deepEqual(find(x), [], x);
});
