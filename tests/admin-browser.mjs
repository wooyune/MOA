// tests/session-browser.sh가 부름. 가짜 Supabase(메모리)로 운영자 화면을 확인. 운영에 접속하지 않음
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const API = 3990, APP = 3991, base = `http://localhost:${APP}`;
const only = process.argv[2];

// ── 가짜 서버 ─────────────────────────────────────────────
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const ID = { ops: "f0000000-0000-4000-8000-000000000001", other: "f0000000-0000-4000-8000-000000000002" };
/** 운영자 명단에서의 권한(none이면 명단에 없음), 함수가 아직 없는지, 등록된 인증 기기 */
let w;
const reset = (o = {}) => (w = { role: "owner", missing: false, factors: [], down: null, calls: [], flags: { feedback: 2, news: 0 }, testers: ["베타하나"], logs: 0, ...o });
reset();
const user = (id) => ({ id, aud: "authenticated", role: "authenticated", email: "ops@fake.test", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z", identities: [], factors: id === ID.ops ? w.factors : [] });
const session = (id, aal) => ({ access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, role: "authenticated", aud: "authenticated", aal, exp: 4000000000, iat: 1700000000, session_id: id })}.c2ln`, token_type: "bearer", expires_in: 999999, expires_at: 4000000000, refresh_token: "r", user: user(id) });
const cookie = (id, aal) => ({ name: "sb-localhost-auth-token", value: "base64-" + b64(session(id, aal)), domain: "localhost", path: "/" });
const state = (me) => (me?.sub !== ID.ops || w.role === "none" ? "none" : me.aal === "aal2" ? w.role : "mfa");
const factor = (id, status) => ({ id, friendly_name: "", factor_type: "totp", status, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" });
const ago = (n) => new Date(Date.now() + 9 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
/** 최근 12일만 모았고 그중 하루(5일 전)가 빠진 통계. none이면 모으기 전 */
const stats = (n) => {
  const none = w.stats === "none";
  const r = (num, den) => (none ? null : { num, den });
  return {
    since: none ? null : ago(12), until: none ? null : ago(1), members: { total: 142, joined: n === 7 ? 4 : 19 },
    active: { today: none ? null : 24, wau: none ? null : 61, mau: null, days: Array.from({ length: n }, (_, i) => ({ day: ago(n - i), n: none || n - i > 12 || n - i === 5 ? null : 17 + ((i * 7) % 12) })) },
    devices: none ? null : { mobile: 63, pc: 14, both: 20 },
    rates: { d7: r(14, 25), d30: null, confirm14: r(5, 11), second30: r(0, 0), invite_host30: null, guest_signup30: null },
    confirmDays: none ? null : { median: 2.4, n: 5 },
    rooms: { created: 38, confirmed: none ? null : 25, deleted: none ? null : 4, online: 24, offline: 12, unset: 2 }, guests: none ? null : 31, records: { on: 52, has: 44, reviewed: 17 },
    todo: w.role === "owner" ? { fresh: 2, waiting: 1, testing: 0 } : null,
  };
};
const rpcs = {
  admin_stats: (b) => stats(b.p_days),
  admin_flags: () => ({ flags: Object.entries(w.flags).map(([key, level]) => ({ key, level, changed_at: "2026-12-01T00:00:00Z" })), testers: w.testers }),
  admin_set_flag: (b) => ((w.flags[b.p_key] = b.p_level), null),
  admin_tester: (b) => {
    const n = b.p_nick.trim();
    if (n === "없는사람") return "not_found";
    w.testers = b.p_on ? [...new Set([...w.testers, n])] : w.testers.filter((t) => t !== n);
    return "ok";
  },
  admin_logs: (b) => Array.from({ length: Math.min(50, (b.p_before ?? w.logs + 1) - 1) }, (_, i) => {
    const id = (b.p_before ?? w.logs + 1) - 1 - i;
    return { id, at: "2026-12-01T15:30:00Z", admin: id === 1 ? null : "이음", action: id % 2 ? "flag" : "tester_on", target: id % 2 ? "feedback:2" : null };
  }),
};
const server = http.createServer((q, s) => {
  let raw = "";
  q.on("data", (c) => (raw += c));
  q.on("end", () => {
    const cors = { "access-control-allow-origin": q.headers.origin ?? "*", "access-control-allow-headers": q.headers["access-control-request-headers"] ?? "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
    const send = (code, o) => {
      s.writeHead(code, { "content-type": "application/json", "x-supabase-api-version": "2024-01-01", ...cors }); // 이 헤더가 있어야 오류 code를 읽음
      s.end(q.method === "HEAD" || o === undefined ? undefined : JSON.stringify(o));
    };
    if (q.method === "OPTIONS") return send(200, {});
    const path = q.url.split("?")[0];
    let me = null;
    try {
      me = JSON.parse(Buffer.from(q.headers.authorization.split(".")[1], "base64url"));
    } catch {}
    const body = raw ? JSON.parse(raw) : {};
    const name = path.startsWith("/rest/v1/rpc/") ? path.slice(13) : `${q.method} ${path.replace(/^\/auth\/v1/, "")}`;
    if (path.startsWith("/rest/v1/rpc/admin_") || path.includes("/factors")) w.calls.push(name);
    if (w.down && name.includes(w.down)) return send(500, { code: "XX000", message: "local down" });
    if (path === "/auth/v1/user") return me ? send(200, user(me.sub)) : send(401, { msg: "no" });
    if (path === "/auth/v1/factors") {
      if (w.factors.length) return send(422, { code: "mfa_factor_name_conflict", message: "conflict" });
      w.factors = [factor("new1", "unverified")];
      return send(200, { id: "new1", type: "totp", totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><path d="M0 0h10v10H0z"/></svg>', secret: "TESTSECRET234", uri: "otpauth://x" } });
    }
    const f = /^\/auth\/v1\/factors\/(\w+)(\/\w+)?$/.exec(path);
    if (f && q.method === "DELETE") {
      w.factors = w.factors.filter((x) => x.id !== f[1]);
      return send(200, { id: f[1] });
    }
    if (f?.[2] === "/challenge") return send(200, { id: "ch1", type: "totp", expires_at: 4000000000 });
    if (f?.[2] === "/verify") {
      if (body.code !== "123456") return send(422, { code: "mfa_verification_failed", message: "Invalid TOTP code entered" });
      w.factors = w.factors.map((x) => (x.id === f[1] ? { ...x, status: "verified" } : x));
      return send(200, session(me.sub, "aal2"));
    }
    if (name === "admin_state") return w.missing ? send(404, { code: "PGRST202", message: "no function" }) : send(200, state(me));
    if (rpcs[name]) {
      if (state(me) !== "owner" && !(name === "admin_stats" && state(me) === "viewer")) return send(403, { code: "42501", message: "not found" });
      return send(200, rpcs[name](body));
    }
    send(path.startsWith("/rest/v1/rpc/") ? 404 : 200, path.startsWith("/rest/v1/rpc/") ? { code: "PGRST202" } : []);
  });
});

// ── 도우미 ────────────────────────────────────────────────
let browser;
const GONE = "페이지를 찾을 수 없어요";
const SECRET = /운영자|기능 공개|작업 기록|테스트 사용자|2단계 인증/;
const open = async (aal = "aal2", id = ID.ops, size = { width: 1280, height: 800 }) => {
  const c = await browser.newContext({ viewport: size, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await c.addCookies([cookie(id, aal)]);
  return c;
};
const go = async (c, path) => {
  const p = await c.newPage();
  p.setDefaultTimeout(8000);
  await p.goto(base + path);
  return p;
};
const sees = (p, t) => p.getByText(t).first().waitFor();
const btn = (p, name) => p.getByRole("button", { name, exact: true });
const level = (p, feature, name) => p.getByRole("radiogroup", { name: feature }).getByRole("radio", { name, exact: true });
const gone = async (c, path) => {
  const p = await go(c, path);
  await sees(p, GONE);
  assert.doesNotMatch(await p.locator("body").innerText(), SECRET);
  const cookies = (await c.cookies()).map((x) => `${x.name}=${x.value}`).join("; ");
  assert.doesNotMatch(await fetch(base + path, { headers: { cookie: cookies } }).then((r) => r.text()), SECRET, `${path} HTML`);
  assert.deepEqual(w.calls.filter((x) => x !== "admin_state"), [], "운영자 함수를 부름");
};

const T = {
  async "운영자가 아니면 주소를 알아도 없는 페이지"() {
    reset({ role: "none" });
    const c = await open("aal2");
    for (const path of ["/admin", "/admin/flags", "/admin/log", "/admin/zzz"]) await gone(c, path);
    await c.close();
  },
  async "로그인하지 않으면 로그인 화면"() {
    reset();
    const c = await browser.newContext();
    const p = await go(c, "/admin/flags");
    assert.match(p.url(), /\/login/);
    assert.doesNotMatch(await p.locator("body").innerText(), SECRET);
    await c.close();
  },
  async "DB 함수가 아직 없거나 서버가 답하지 않아도 없는 페이지"() {
    const c = await open("aal2");
    reset({ missing: true });
    await gone(c, "/admin");
    reset({ down: "admin_state" });
    await gone(c, "/admin/flags");
    await c.close();
  },
  async "등록된 기기가 있으면 6자리만 넣고 들어감"() {
    reset({ factors: [factor("old1", "verified")] });
    const c = await open("aal1");
    const p = await go(c, "/admin/flags");
    const code = p.getByLabel("인증 번호 6자리");
    await code.waitFor();
    assert.equal(await p.getByRole("img", { name: /QR/ }).count(), 0);
    assert.ok(!w.calls.includes("admin_flags"), "인증 전에 부름");
    await code.fill("000000");
    await btn(p, "확인하고 들어가기").click();
    await sees(p, "번호가 맞지 않아요");
    await code.fill("123 456"); // 앱에서 복사하면 사이에 빈칸이 들어옴
    await btn(p, "확인하고 들어가기").click();
    await level(p, "의견 보내기", "전체").waitFor();
    await c.close();
  },
  async "등록하다 만 기기는 지우고 새 QR, 이미 쓰는 기기는 지우지 않음"() {
    reset({ factors: [factor("half1", "unverified")] });
    const c = await open("aal1");
    const p = await go(c, "/admin/flags");
    await btn(p, "인증 앱 등록하기").click();
    await p.getByRole("img", { name: /QR/ }).waitFor();
    await sees(p, "TESTSECRET234");
    assert.ok(w.calls.includes("DELETE /factors/half1"));
    await p.getByLabel("인증 번호 6자리").fill("123456");
    await btn(p, "확인하고 들어가기").click();
    await level(p, "의견 보내기", "전체").waitFor();
    assert.doesNotMatch(await p.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })), /TESTSECRET/);
    await c.close();
  },
  async "인증 상태를 못 읽으면 새로 등록시키지 않고 다시 시도"() {
    reset({ factors: [factor("old1", "verified")] });
    const c = await open("aal1");
    const p = await c.newPage();
    p.setDefaultTimeout(8000);
    let fail = true;
    await p.route("**/auth/v1/user", (r) => (fail ? r.abort() : r.continue()));
    await p.goto(base + "/admin");
    await btn(p, "다시 시도").waitFor();
    assert.equal(await btn(p, "인증 앱 등록하기").count(), 0);
    fail = false;
    await btn(p, "다시 시도").click();
    await p.getByLabel("인증 번호 6자리").waitFor();
    await c.close();
  },
  async "통계만 보는 운영자에게는 현황과 이용 분석만"() {
    reset({ role: "viewer" });
    const c = await open("aal2");
    const p = await go(c, "/admin");
    await sees(p, "하루 활성 사용자");
    assert.deepEqual(await p.getByRole("navigation", { name: "운영자 메뉴" }).getByRole("link").allInnerTexts(), ["현황", "이용 분석"]);
    assert.doesNotMatch(await p.locator("body").innerText(), /확인할 일|의견|소식|기능 공개|작업 기록/);
    w.calls = [];
    await gone(c, "/admin/feedback");
    await gone(c, "/admin/news");
    await gone(c, "/admin/flags");
    await gone(c, "/admin/log");
    await c.close();
  },
  async "공개 단계는 확인 창 뒤에 저장하고, 실패하면 원래 값 그대로"() {
    reset();
    const c = await open("aal2");
    const p = await go(c, "/admin");
    await sees(p, "확인할 일");
    await p.getByRole("link", { name: "기능 공개" }).click();
    await level(p, "의견 보내기", "비활성").click();
    assert.equal(w.flags.feedback, 2, "묻기 전에 저장함");
    await btn(p.getByRole("dialog"), "취소").click();
    assert.equal(await level(p, "의견 보내기", "전체").getAttribute("aria-checked"), "true");
    w.down = "admin_set_flag";
    await level(p, "의견 보내기", "비활성").click();
    await btn(p.getByRole("dialog"), "비활성으로 바꾸기").click();
    await sees(p, "저장하지 못했어요");
    assert.equal(await level(p, "의견 보내기", "전체").getAttribute("aria-checked"), "true");
    w.down = null;
    await btn(p.getByRole("dialog"), "비활성으로 바꾸기").click();
    await p.getByRole("dialog").waitFor({ state: "detached" });
    assert.equal(await level(p, "의견 보내기", "비활성").getAttribute("aria-checked"), "true");
    assert.equal(w.flags.feedback, 0);
    await c.close();
  },
  async "테스트 사용자를 닉네임으로 넣고 뺌"() {
    reset();
    const c = await open("aal2");
    const p = await go(c, "/admin/flags");
    await sees(p, "베타하나");
    await p.getByLabel("닉네임").fill("없는사람");
    await btn(p, "추가").click();
    await sees(p, "닉네임이 맞는 회원이 없어요");
    await p.getByLabel("닉네임").fill("베타둘");
    await btn(p, "추가").click();
    await btn(p, "베타둘 빼기").waitFor();
    assert.equal(await p.getByLabel("닉네임").inputValue(), "");
    await btn(p, "베타하나 빼기").click();
    await btn(p, "베타하나 빼기").waitFor({ state: "detached" });
    assert.deepEqual(w.testers, ["베타둘"]);
    await c.close();
  },
  async "작업 기록은 50개씩 이어서 보임"() {
    reset({ logs: 51 });
    const c = await open("aal2");
    const p = await go(c, "/admin/log");
    await sees(p, "의견 보내기 → 전체");
    assert.equal(await p.getByRole("listitem").filter({ hasText: "2026. 12. 2." }).count(), 50, "한국 시간 날짜");
    await btn(p, "더 보기").click();
    await sees(p, "탈퇴한 운영자");
    assert.equal(await btn(p, "더 보기").count(), 0);
    await c.close();
  },
  async "현황의 숫자를 누르면 이용 분석의 그 지표가 펼쳐짐"() {
    reset();
    const c = await open("aal2");
    const p = await go(c, "/admin");
    await p.getByRole("link", { name: /7일 재사용/ }).click();
    await p.waitForURL(/\/admin\/analysis\?m=d7$/);
    const one = (name) => p.getByRole("button", { name });
    await one(/^7일 재사용률/).waitFor();
    assert.equal(await one(/^7일 재사용률/).getAttribute("aria-expanded"), "true");
    assert.match(await one(/^7일 재사용률/).innerText(), /56%\s+14\/25명/);
    await sees(p, "가입한 지 7일이 지난 회원");
    assert.match(await one(/^14일 안 확정률/).innerText(), /5\/11개\s+표본 적음/);
    assert.match(await one(/^두 번째 방 개설률/).innerText(), /자료 없음/);
    assert.match(await one(/^초대 화면에서 참여까지/).innerText(), /미측정/);
    await one(/^두 번째 방 개설률/).click();
    assert.equal(await p.locator('[aria-expanded="true"]').count(), 1);
    await c.close();
  },
  async "자료 없는 날은 회색 칸이고 선이 끊김, 좌우 키와 표로도 봄"() {
    reset();
    const c = await open("aal2");
    const p = await go(c, "/admin");
    const chart = p.getByRole("slider");
    await chart.waitFor();
    assert.equal(await p.locator("[data-empty]").count(), 2);
    assert.equal(await p.locator("[data-line]").count(), 2, "빠진 날에서 선이 끊김");
    await sees(p, "오늘 지금까지 24명");
    await chart.focus();
    await p.keyboard.press("ArrowRight");
    assert.match(await chart.getAttribute("aria-valuetext"), /일 · \d+명$/);
    for (let i = 0; i < 4; i++) await p.keyboard.press("ArrowLeft");
    const [, m, d] = ago(5).split("-").map(Number);
    assert.equal(await chart.getAttribute("aria-valuetext"), `${m}월 ${d}일 · 자료 없음`);
    await sees(p, `${m}월 ${d}일 · 자료 없음`);
    await p.keyboard.press("Home");
    assert.equal(await chart.getAttribute("aria-valuenow"), "0");
    await p.getByText("표로 보기").click();
    assert.equal(await p.getByRole("cell", { name: "자료 없음" }).count(), 19);
    // 모으기 전: 0이 아니라 자료 없음
    reset({ stats: "none" });
    await p.reload();
    await sees(p, "이용 통계를 아직 모으지 않았어요");
    assert.equal(await p.locator("[data-line]").count(), 0);
    assert.match(await p.getByRole("link", { name: /^7일 재사용/ }).innerText(), /자료 없음/);
    assert.doesNotMatch(await p.getByRole("main").innerText(), /\b0%|NaN|null/);
    await c.close();
  },
  async "기간을 바꾸면 다시 읽고, 못 읽으면 숫자 대신 [다시 시도]"() {
    reset();
    const c = await open("aal2");
    const p = await go(c, "/admin");
    await sees(p, "최근 30일 새 회원 19명");
    await p.getByRole("radio", { name: "최근 7일" }).click();
    await sees(p, "최근 7일 새 회원 4명");
    assert.match(await p.getByRole("link", { name: /7일 활성/ }).innerText(), /61명/);
    w.down = "admin_stats";
    await p.getByRole("radio", { name: "최근 90일" }).click();
    await btn(p, "다시 시도").waitFor();
    assert.doesNotMatch(await p.getByRole("main").innerText(), /142|0명/);
    w.down = null;
    await btn(p, "다시 시도").click();
    await sees(p, "최근 90일 새 회원 19명");
    await c.close();
  },
  async "다른 탭에서 계정이 바뀌면 운영자 내용이 사라짐"() {
    reset();
    const c = await open("aal2");
    const p = await go(c, "/admin/flags");
    await sees(p, "베타하나");
    await c.addCookies([cookie(ID.other, "aal1")]);
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await sees(p, GONE);
    assert.doesNotMatch(await p.locator("body").innerText(), /베타하나/);
    await c.close();
  },
  async "화면이 다 뜨기 전에 계정이 바뀌어도 앞사람의 운영자 내용이 남지 않음"() {
    reset();
    const c = await open("aal2");
    const p = await c.newPage();
    let release = () => {};
    const held = new Promise((r) => (release = r));
    await p.route("**/auth/v1/user", async (r) => (await held, r.continue()));
    const asked = p.waitForRequest("**/auth/v1/user");
    await p.goto(base + "/admin/flags");
    await asked;
    await sees(p, "베타하나");
    await c.addCookies([cookie(ID.other, "aal1")]);
    release();
    await sees(p, GONE);
    assert.doesNotMatch(await p.locator("body").innerText(), /베타하나/);
    await c.close();
  },
  async "좁은 화면부터 PC까지 가로로 넘치지 않음"() {
    for (const width of [320, 390, 768, 1280]) {
      reset({ logs: 3, testers: ["가나다라마바사아자차", "베타하나", "Alphabeta12"] });
      const c = await open("aal2", ID.ops, { width, height: 800 });
      const p = await go(c, "/admin/flags");
      const check = async (what) => {
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${what}`);
        if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/admin-${width}-${what}.png` });
      };
      await sees(p, "베타하나");
      await check("flags");
      await p.getByRole("link", { name: "작업 기록" }).click();
      await sees(p, "탈퇴한 운영자");
      await check("log");
      await p.goto(base + "/admin");
      await sees(p, "기록 기능");
      await check("dash");
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/admin-${width}-dash-full.png`, fullPage: true });
      await p.goto(base + "/admin/analysis?m=d7");
      await sees(p, "분모");
      await check("analysis");
      await c.close();
      reset();
      const m = await open("aal1", ID.ops, { width, height: 800 });
      const q = await go(m, "/admin");
      await btn(q, "인증 앱 등록하기").click();
      await sees(q, "TESTSECRET234");
      assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} mfa`);
      if (process.env.SHOTS) await q.screenshot({ path: `${process.env.SHOTS}/admin-${width}-mfa.png` });
      await m.close();
    }
  },
};

// ── 실행 ─────────────────────────────────────────────────
await new Promise((r) => server.listen(API, r));
const app = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(APP)], { stdio: "ignore" });
let bad = 0;
try {
  for (let i = 0; i < 60 && !(await fetch(base + "/login").then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
  browser = await chromium.launch();
  for (const [name, run] of Object.entries(T)) {
    if (only && !name.includes(only)) continue;
    const t = Date.now();
    try {
      await run();
      console.log(`ok   ${name} (${Date.now() - t}ms)`);
    } catch (e) {
      bad++;
      console.log(`실패 ${name}\n     ${String(e.message).split("\n").slice(0, 9).join("\n     ")}`);
      if (process.env.DUMP) for (const p of browser.contexts().flatMap((c) => c.pages())) console.log("     화면", p.url(), JSON.stringify((await p.locator("body").innerText()).slice(0, 300)), w.calls);
      for (const c of browser.contexts()) await c.close();
    }
  }
} finally {
  await browser?.close();
  app.kill();
  server.close();
  server.closeAllConnections();
}
process.exitCode = bad ? 1 : 0;
