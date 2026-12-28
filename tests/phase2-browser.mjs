// tests/session-browser.sh가 부름. 가짜 Supabase(메모리)로 2.0 2차 기능(의견 보내기 · 새 소식 · 방문 표시)을 회원과 운영자 양쪽에서 확인. 운영에 접속하지 않음
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const API = 3990, APP = 3991, base = `http://localhost:${APP}`;
const only = process.argv[2];

// ── 가짜 서버 ─────────────────────────────────────────────
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const ID = { ga: "f0000000-0000-4000-8000-000000000001", na: "f0000000-0000-4000-8000-000000000002", ops: "f0000000-0000-4000-8000-000000000009" };
const NICK = { [ID.ga]: "가람", [ID.na]: "나루", [ID.ops]: "운영하나" };
let w;
const row = (id, o = {}) => ({ id, user_id: ID.na, kind: "bug", screen: "home", body: `예시 의견 ${id}번이에요`, wide: false, want_reply: true, status: "new", dup_of: null, reply: null, created_at: "2026-12-01T15:30:00Z", ...o });
const reset = (o = {}) => (w = { keys: ["feedback"], rows: [], notis: [], calls: [], down: null, wait: null, answer: null, news: [], seen: "2026-12-01T00:00:00Z", terms: 2, days: [], signups: [], ...o });
reset();
const user = (id) => ({ id, aud: "authenticated", role: "authenticated", email: "x@fake.test", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z", identities: [] });
const session = (id, aal) => ({ access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, role: "authenticated", aud: "authenticated", aal, exp: 4000000000, iat: 1700000000, session_id: id })}.c2ln`, token_type: "bearer", expires_in: 999999, expires_at: 4000000000, refresh_token: "r", user: user(id) });
const cookie = (id, aal) => ({ name: "sb-localhost-auth-token", value: "base64-" + b64(session(id, aal)), domain: "localhost", path: "/" });
const post = (id, o = {}) => ({ id, kind: "update", title: `소식 ${id}번`, body: `본문 ${id}번이에요`, help: null, status: "published", published_at: `2026-12-${10 + id}T01:00:00Z`, updated_at: "2026-12-01T00:00:00Z", ...o });
const posted = () => w.news.filter((n) => n.status === "published").sort((a, b) => (a.published_at < b.published_at ? 1 : -1));
const profile = (id) => ({ id, nickname: NICK[id], tag: "0001", avatar_url: null, kakao_nickname: null });
const tables = {
  profiles: (id) => [profile(id)],
  user_settings: (id) => [{ user_id: id, routine: null, routine_offline: null, apply_events: true, visibility: "busy", notify: { home_guide: false, member_guide: false, host_guide: false }, terms_version: w.terms, terms_agreed_at: w.terms ? "2026-01-01T00:00:00Z" : null, push_asked: true, default_category_name: null, records_enabled: false, records_paused_at: null, records_gaps: [], records_synced_at: null }],
  notifications: (id) => w.notis.filter((n) => n.user_id === id),
};
const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const rpcs = {
  my_features: () => ({ keys: w.keys, news: w.keys.includes("news") ? posted().filter((n) => n.published_at > w.seen).length : 0 }),
  news_list: () => posted().map((n) => ({ ...without(n, "status", "updated_at"), is_new: n.published_at > w.seen })),
  news_seen: (_, b) => (b.p_until > w.seen && (w.seen = b.p_until), null),
  admin_news: () => [...w.news.filter((n) => n.status === "draft"), ...posted()],
  admin_news_save: (_, b) => {
    const v = { kind: b.p_kind, title: b.p_title, body: b.p_body, help: b.p_help };
    if (b.p_id) return Object.assign(w.news.find((n) => n.id === b.p_id), v).id;
    w.news.push(post(w.news.length + 1, { ...v, status: "draft", published_at: null }));
    return w.news.length;
  },
  admin_news_publish: (_, b) => (Object.assign(w.news.find((n) => n.id === b.p_id), b.p_on ? { status: "published", published_at: "2026-12-24T01:00:00Z" } : { status: "draft", published_at: null }), null),
  track_day: (me, b) => (w.days.push([me, b.p_wide]), null),
  stats_guest_signup: (_, b) => (w.signups.push(b), null),
  send_feedback: (me, b) => {
    if (w.answer) return w.answer;
    w.rows.unshift(row(Math.max(0, ...w.rows.map((r) => r.id)) + 1, { user_id: me, kind: b.p_kind, screen: b.p_screen, body: b.p_body, wide: b.p_wide, want_reply: b.p_reply }));
    return "ok";
  },
  my_feedback: (me) => w.rows.filter((r) => r.user_id === me).map((r) => without(r, "user_id", "wide", "dup_of")),
  admin_feedback: (_, b) => ({
    items: w.rows.filter((r) => (!b.p_status || r.status === b.p_status) && (!b.p_before || r.id < b.p_before)).slice(0, 50).map((r) => ({ ...without(r, "user_id"), dups: w.rows.filter((d) => d.dup_of === r.id).length })),
    counts: Object.fromEntries(["new", "reviewing", "planned", "done"].map((s) => [s, w.rows.filter((r) => r.status === s).length])),
  }),
  admin_feedback_set: (_, b) => {
    const r = w.rows.find((x) => x.id === b.p_id);
    r.dup_of = b.p_dup;
    const s = b.p_dup ? w.rows.find((x) => x.id === b.p_dup).status : b.p_status;
    w.rows.forEach((x) => (x === r || x.dup_of === r.id) && (x.status = s));
    return null;
  },
  admin_feedback_reply: (_, b) => {
    const r = w.rows.find((x) => x.id === b.p_id);
    if (!r.reply) w.notis.push({ id: 1, user_id: r.user_id, type: "feedback_reply", room_id: null, actor_id: null, data: {}, read_at: null, result: null, created_at: new Date().toISOString() });
    r.reply = b.p_text;
    return null;
  },
};
const server = http.createServer((q, s) => {
  let raw = "";
  q.on("data", (c) => (raw += c));
  q.on("end", async () => {
    const cors = { "access-control-allow-origin": q.headers.origin ?? "*", "access-control-allow-headers": q.headers["access-control-request-headers"] ?? "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
    const send = (code, o, h = {}) => {
      s.writeHead(code, { "content-type": "application/json", "x-supabase-api-version": "2024-01-01", ...cors, ...h });
      s.end(q.method === "HEAD" || code === 204 ? undefined : JSON.stringify(o));
    };
    if (q.method === "OPTIONS") return send(200, {});
    const path = q.url.split("?")[0];
    let me = null;
    try {
      me = JSON.parse(Buffer.from(q.headers.authorization.split(".")[1], "base64url"));
    } catch {}
    const body = raw ? JSON.parse(raw) : {};
    if (path === "/auth/v1/user") return me ? send(200, user(me.sub)) : send(401, { msg: "no" });
    if (path === "/auth/v1/logout") return send(204);
    if (path.startsWith("/rest/v1/rpc/")) {
      const name = path.slice(13);
      if (/feedback|news/.test(name)) w.calls.push([name, body]);
      if (w.wait) await w.wait;
      if (w.down === name) return send(500, { code: "XX000", message: body.p_body });
      if (name === "admin_state") return send(200, me?.sub !== ID.ops ? "none" : me.aal === "aal2" ? "owner" : "mfa");
      if ((name.startsWith("admin_") && (me?.sub !== ID.ops || me.aal !== "aal2")) || (name === "send_feedback" && !w.keys.includes("feedback")) || (name === "news_list" && !w.keys.includes("news"))) return send(403, { code: "42501", message: "closed" });
      return send(200, rpcs[name]?.(me?.sub, body) ?? null);
    }
    const table = path.slice(9);
    const list = me && tables[table] ? tables[table](me.sub) : [];
    if (q.method === "HEAD") return send(200, null, { "content-range": `*/${table === "notifications" ? list.filter((n) => !n.read_at).length : 0}` });
    if (q.method === "PATCH" && table === "user_settings") w.terms = body.terms_version ?? w.terms;
    if (q.method === "PATCH" && table === "notifications") list.forEach((n) => Object.assign(n, body));
    send(200, list);
  });
});

// ── 도우미 ────────────────────────────────────────────────
let browser;
const logs = [];
const open = async (id = ID.ga, size = { width: 390, height: 844 }) => {
  const c = await browser.newContext({ viewport: size, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  if (id) await c.addCookies([cookie(id, id === ID.ops ? "aal2" : "aal1")]);
  c.on("console", (m) => logs.push(m.text()));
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
const radio = (p, name) => p.getByRole("radio", { name, exact: true });
const body = (p) => p.getByRole("textbox", { name: "내용" });
const text = (p) => p.locator("body").innerText();
const sent = () => w.calls.filter(([n]) => n === "send_feedback");
const fits = async (p, what) => {
  const { width } = p.viewportSize();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${what} 가로로 넘침`);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/fb-${width}-${what}.png`, fullPage: true });
};
const menu = async (p) => {
  await btn(p, "메뉴").click();
  await p.getByRole("menuitem", { name: "도움말" }).waitFor();
};

const T = {
  async "⋯ 메뉴에서 열면 보던 화면이 골라져 있고, 보내면 [내가 보낸 의견]에 보임"() {
    reset();
    const c = await open();
    const p = await go(c, "/rooms");
    await p.waitForFunction(() => performance.getEntriesByType("resource").some((r) => r.name.includes("my_features")));
    await menu(p);
    await p.getByRole("menuitem", { name: "의견 보내기" }).click();
    await body(p).waitFor();
    assert.equal(await p.getByLabel("어느 화면인가요?").inputValue(), "모임방");
    assert.ok(!/rooms/.test(p.url()), "주소에 방 주소를 넣지 않음");
    await radio(p, "기능 제안").click();
    assert.ok(await btn(p, "보내기").isDisabled());
    await body(p).fill("  네글자야  ");
    assert.ok(await btn(p, "보내기").isDisabled(), "앞뒤 빈칸은 세지 않음");
    await body(p).fill("이름으로 찾고 싶어요");
    await btn(p, "보내기").click();
    await sees(p, "의견을 보냈어요");
    assert.deepEqual(sent()[0][1], { p_kind: "idea", p_screen: "room", p_body: "이름으로 찾고 싶어요", p_wide: false, p_reply: true });
    await btn(p, "보낸 의견 보기").click();
    await sees(p, "이름으로 찾고 싶어요");
    await sees(p, "접수");
    await sees(p, "답변이 오면 알림창에 알려 드려요");
    // 다시 쓰면 빈칸부터
    await radio(p, "보내기").click();
    assert.equal(await body(p).inputValue(), "");
    await c.close();
  },
  async "빠르게 두 번 눌러도 한 번만 보냄"() {
    reset();
    const c = await open();
    const p = await go(c, "/feedback");
    await body(p).fill("두 번 눌러 볼게요");
    let done;
    w.wait = new Promise((r) => (done = r));
    await btn(p, "보내기").evaluate((b) => (b.click(), b.click(), b.click()));
    await p.waitForTimeout(300);
    w.wait = null;
    done();
    await sees(p, "의견을 보냈어요");
    assert.equal(sent().length, 1);
    await c.close();
  },
  async "실패하면 쓴 내용이 남고, 콘솔에 본문이 없음"() {
    reset({ down: "send_feedback" });
    logs.length = 0;
    const c = await open();
    const p = await go(c, "/feedback");
    await body(p).fill("콘솔에 남으면 안 되는 글");
    await btn(p, "보내기").click();
    await sees(p, "보내지 못했어요. 다시 시도해 주세요.");
    assert.equal(await body(p).inputValue(), "콘솔에 남으면 안 되는 글");
    w.down = null;
    w.answer = "limit";
    await btn(p, "보내기").click();
    await sees(p, "오늘은 5개까지 보낼 수 있어요");
    assert.equal(await body(p).inputValue(), "콘솔에 남으면 안 되는 글");
    w.answer = "same"; // 앞에서 이미 받은 것
    await btn(p, "보내기").click();
    await sees(p, "의견을 보냈어요");
    assert.ok(logs.some((l) => l.includes("[moa] feedback send server")), logs.join("\n"));
    assert.ok(!logs.some((l) => l.includes("콘솔에 남으면")), logs.join("\n"));
    await c.close();
  },
  async "쓰던 내용은 다른 화면에 갔다 와도 남고, 보내거나 로그아웃하면 지워짐"() {
    reset();
    const c = await open();
    const p = await go(c, "/feedback?from=home");
    await body(p).fill("쓰다가 만 의견이에요");
    await radio(p, "사용 불편").click();
    await p.goto(base + "/me");
    await btn(p, "로그아웃").first().waitFor();
    await p.goto(base + "/feedback?from=account");
    await body(p).waitFor();
    assert.equal(await body(p).inputValue(), "쓰다가 만 의견이에요");
    assert.equal(await radio(p, "사용 불편").getAttribute("aria-checked"), "true");
    assert.equal(await p.getByLabel("어느 화면인가요?").inputValue(), "홈 · 내 일정", "쓰던 것이 먼저");
    const kept = () => p.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }));
    assert.match(await kept(), /쓰다가 만/);
    await p.goto(base + "/me");
    await btn(p, "로그아웃").first().click();
    await btn(p.getByRole("dialog"), "로그아웃").click();
    await p.waitForURL(/\/login/);
    assert.doesNotMatch(await kept(), /쓰다가 만/);
    await c.addCookies([cookie(ID.na, "aal1")]);
    await p.goto(base + "/feedback");
    assert.equal(await body(p).inputValue(), "");
    await body(p).fill("보내면 지워지는 글");
    await btn(p, "보내기").click();
    await sees(p, "의견을 보냈어요");
    assert.doesNotMatch(await kept(), /보내면 지워지는/);
    await c.close();
  },
  async "꺼져 있으면 메뉴에 없고 주소로 열어도 못 보내지만, 보낸 목록은 보임"() {
    reset({ keys: [], rows: [row(3, { user_id: ID.ga, body: "예전에 보낸 의견" })] });
    const c = await open();
    const p = await go(c, "/feedback");
    await sees(p, "지금은 의견을 받지 않아요");
    assert.equal(await body(p).count(), 0);
    await radio(p, "내가 보낸 의견").click();
    await sees(p, "예전에 보낸 의견");
    await p.goto(base + "/rooms");
    await menu(p);
    assert.equal(await p.getByRole("menuitem", { name: "의견 보내기" }).count(), 0);
    await p.goto(base + "/me");
    await sees(p, "알림 설정");
    assert.equal(await p.getByRole("switch", { name: "의견 답변" }).count(), 0);
    await c.close();
  },
  async "보낸 목록을 못 불러오면 빈 목록으로 보이지 않음"() {
    reset({ down: "my_feedback" });
    const c = await open();
    const p = await go(c, "/feedback?tab=mine");
    await btn(p, "다시 시도").waitFor();
    w.down = null;
    await btn(p, "다시 시도").click();
    await sees(p, "아직 보낸 의견이 없어요");
    await c.close();
  },
  async "운영자가 답하면 알림창에서 답변으로 이어짐"() {
    reset({ rows: [row(2), row(1, { user_id: ID.ga, body: "테스트 알림이 안 와요", want_reply: true })] });
    const o = await open(ID.ops, { width: 1280, height: 800 });
    const a = await go(o, "/admin/feedback");
    await a.getByRole("button", { name: /테스트 알림이 안 와요/ }).click();
    assert.doesNotMatch(await text(a), /가람|나루/, "보낸 사람은 나오지 않음");
    await btn(a, "답변 보내기").waitFor();
    assert.ok(await btn(a, "답변 보내기").isDisabled());
    await a.getByLabel("답변", { exact: true }).fill("앱을 설치하면 받을 수 있어요");
    await btn(a, "답변 보내기").click();
    await sees(a, "답변을 보냈어요");
    await btn(a, "답변 고치기").waitFor();
    const c = await open(ID.ga);
    const p = await go(c, "/notifications");
    await btn(p, /./).first().waitFor();
    assert.doesNotMatch(await text(p), /앱을 설치하면 받을/);
    await p.getByText("보낸 의견에 답변이 왔어요").click();
    await p.waitForURL(/\/feedback\?tab=mine/);
    await sees(p, "앱을 설치하면 받을 수 있어요");
    await p.goto(base + "/me");
    await p.getByRole("switch", { name: "의견 답변" }).waitFor();
    await o.close();
    await c.close();
  },
  async "운영자: 상태 바꾸기와 묶기, 거르기, 답변을 원하지 않은 의견"() {
    reset({ rows: [row(3, { want_reply: false }), row(2), row(1)] });
    const c = await open(ID.ops, { width: 1280, height: 800 });
    const p = await go(c, "/admin/feedback");
    const item = (id) => p.getByRole("button", { name: new RegExp(`예시 의견 ${id}번`) });
    await item(3).click();
    await sees(p, "답변을 원하지 않은 의견");
    assert.equal(await p.getByLabel("답변", { exact: true }).count(), 0);
    const st = (n) => p.getByRole("radiogroup", { name: "처리 상태" }).getByRole("radio", { name: n, exact: true });
    await st("검토 중").click();
    await btn(p, "검토 중 1").waitFor();
    await item(2).click();
    await p.getByLabel("같은 의견으로 묶기").selectOption({ label: "#3 예시 의견 3번이에요" });
    await btn(p, "검토 중 2").waitFor();
    assert.deepEqual([w.rows[1].dup_of, w.rows[1].status], [3, "reviewing"]);
    await sees(p, "#3의 상태를 따라가요");
    assert.equal(await st("완료").count(), 0);
    // 딸린 것이 있으면 다른 의견에 묶을 수 없음
    await item(3).click();
    await sees(p, "이 의견에 1개가 묶여 있어요");
    assert.equal(await p.getByLabel("같은 의견으로 묶기").count(), 0);
    w.down = "admin_feedback_set";
    await st("완료").click();
    await sees(p, "저장하지 못했어요");
    assert.equal(await st("검토 중").getAttribute("aria-checked"), "true");
    w.down = null;
    await st("완료").click();
    await btn(p, "완료 2").click();
    await item(2).waitFor();
    assert.equal(await item(1).count(), 0);
    await c.close();
  },
  async "운영자: 50개씩 이어서 보고, 모바일에서 뒤로 가면 목록"() {
    reset({ rows: Array.from({ length: 51 }, (_, i) => row(51 - i)) });
    const c = await open(ID.ops);
    const p = await go(c, "/admin/feedback");
    await btn(p, "더 보기").click();
    const last = p.getByRole("button", { name: /예시 의견 1번/ });
    await last.click();
    await sees(p, "처리 상태");
    assert.equal(await last.count(), 0, "모바일은 상세만");
    await p.goBack();
    await last.waitFor();
    assert.equal(await btn(p, "더 보기").count(), 0);
    await c.close();
  },
  async "회원은 운영자 의견 화면을 볼 수 없음"() {
    reset({ rows: [row(1)] });
    const c = await open(ID.ga);
    const p = await go(c, "/admin/feedback");
    await sees(p, "페이지를 찾을 수 없어요");
    assert.equal(w.calls.length, 0);
    await c.close();
  },
  async "새 글이 있으면 ⋯에 점과 숫자, 열어 보면 사라지고 이번에 본 표시는 남음"() {
    reset({ keys: ["feedback", "news"], news: [post(1, { published_at: "2026-11-01T00:00:00Z" }), post(2, { help: "days" }), post(3, { body: "<script>window.hacked = 1</script>\n- **굵은** 목록" }), post(4, { status: "draft", published_at: null })] });
    const c = await open();
    const p = await go(c, "/rooms");
    await btn(p, "메뉴, 새 소식 있음").waitFor();
    assert.equal(await p.getByRole("dialog").count(), 0, "팝업을 띄우지 않음");
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/news-dot.png` });
    await btn(p, "메뉴, 새 소식 있음").click();
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/news-menu.png` });
    await p.getByRole("menuitem", { name: "새 소식, 새 글 2개" }).click();
    await sees(p, "소식 1번");
    assert.equal(await p.getByText("새 글", { exact: true }).count(), 2);
    assert.equal(await p.getByText("소식 4번").count(), 0);
    await p.waitForFunction(() => performance.getEntriesByType("resource").filter((r) => r.name.includes("my_features")).length >= 2);
    assert.equal(w.seen, "2026-12-13T01:00:00Z", "목록에서 본 데까지만 읽음");
    assert.equal(await p.getByText("새 글", { exact: true }).count(), 2, "떠날 때까지 남음");
    await p.getByRole("button", { name: /소식 3번/ }).click();
    await sees(p, "<script>window.hacked = 1</script>");
    assert.equal(await p.evaluate(() => window.hacked), undefined);
    await p.getByRole("button", { name: /소식 2번/ }).click();
    await btn(p, "관련 도움말 보기").click();
    await p.getByRole("dialog").getByText("여러 날을 한 번에 바꾸려면요?").waitFor();
    await btn(p.getByRole("dialog"), "닫기").click();
    await btn(p, "뒤로").click();
    await btn(p, "메뉴").waitFor();
    assert.equal(await btn(p, "메뉴, 새 소식 있음").count(), 0);
    await c.close();
  },
  async "새 소식을 못 불러오면 읽은 것으로 하지 않음, 꺼져 있으면 메뉴에 없음"() {
    reset({ keys: ["news"], news: [post(1)], down: "news_list" });
    const c = await open();
    const p = await go(c, "/news");
    await btn(p, "다시 시도").waitFor();
    assert.ok(!w.calls.some(([n]) => n === "news_seen"));
    w.down = null;
    await btn(p, "다시 시도").click();
    await sees(p, "소식 1번");
    w.keys = [];
    await p.goto(base + "/news");
    await sees(p, "지금은 새 소식을 볼 수 없어요");
    await p.goto(base + "/rooms");
    await menu(p);
    assert.equal(await p.getByRole("menuitem", { name: /새 소식/ }).count(), 0);
    await c.close();
  },
  async "운영자: 소식을 쓰고 임시 저장, 확인한 뒤 게시, 고치기, 내리기"() {
    reset({ keys: ["news"] });
    const c = await open(ID.ops, { width: 1280, height: 800 });
    const p = await go(c, "/admin/news");
    await sees(p, "아직 쓴 소식이 없어요");
    await btn(p, "소식 쓰기").click();
    assert.ok(await btn(p, "게시하기").isDisabled());
    await radio(p, "공지").click();
    await p.getByLabel("제목").fill("연휴 안내");
    await p.getByRole("textbox", { name: "내용" }).fill("**연휴**에는 답변이 늦어요\n|");
    await p.getByLabel("연결할 도움말").selectOption({ label: "여러 날을 한 번에 바꾸려면요?" });
    await p.getByRole("region", { name: "회원에게 보이는 모습" }).getByText("연휴", { exact: true }).waitFor();
    // 게시가 실패해도 쓴 글은 하나로 남고, 다시 누르면 이어서 됨
    w.down = "admin_news_publish";
    await btn(p, "게시하기").click();
    assert.equal(w.news.length, 0, "묻기 전에 저장함");
    await btn(p.getByRole("dialog"), "게시").click();
    await sees(p, "임시 저장은 했지만 게시하지 못했어요");
    w.down = null;
    await btn(p.getByRole("dialog"), "게시").click();
    await sees(p, "소식을 게시했어요");
    assert.deepEqual(w.news.map((n) => [n.kind, n.title, n.help, n.status]), [["notice", "연휴 안내", "days", "published"]]);
    // 고치기
    await p.getByRole("button", { name: /연휴 안내/ }).click();
    await p.getByLabel("제목").fill("연휴 답변 안내");
    w.down = "admin_news_save";
    await btn(p, "고친 내용 게시").click();
    await sees(p, "저장하지 못했어요");
    assert.equal(await p.getByLabel("제목").inputValue(), "연휴 답변 안내");
    w.down = null;
    await btn(p, "고친 내용 게시").click();
    await sees(p, "고친 내용을 게시했어요");
    // 쓰다가 목록에 갔다 와도 남음
    await btn(p, "소식 쓰기").click();
    await p.getByLabel("제목").fill("쓰다 만 소식");
    await p.goBack();
    await btn(p, "소식 쓰기").click();
    assert.equal(await p.getByLabel("제목").inputValue(), "쓰다 만 소식");
    await p.getByRole("textbox", { name: "내용" }).fill("내용");
    await btn(p, "임시 저장").click();
    await sees(p, "임시 저장했어요");
    await p.getByRole("button", { name: /연휴 답변 안내/ }).click();
    await btn(p, "게시 내리기").click();
    await btn(p.getByRole("dialog"), "내리기").click();
    await sees(p, "게시를 내렸어요");
    assert.deepEqual(w.news.map((n) => n.status), ["draft", "draft"]);
    await c.close();
  },
  async "방문 표시: 꺼져 있거나 동의 전이면 0번, 켜지면 새로고침 3번에 1번, 실패해도 화면은 그대로"() {
    const asked = (p) => p.waitForFunction(() => performance.getEntriesByType("resource").some((r) => r.name.includes("my_features")));
    reset({ terms: 3 });
    const c = await open();
    const p = await go(c, "/rooms");
    await asked(p);
    await p.waitForTimeout(300);
    assert.deepEqual(w.days, [], "꺼져 있음");
    reset({ keys: ["stats"], terms: 2 });
    await p.reload();
    await asked(p);
    await p.waitForTimeout(300);
    assert.deepEqual(w.days, [], "예전 처리방침");
    reset({ keys: ["stats"], terms: 3, down: "track_day" });
    await p.reload();
    await sees(p, "아직 참여한 모임이 없어요");
    await p.waitForTimeout(300);
    w.down = null;
    for (let i = 0; i < 3; i++) {
      await p.reload();
      await asked(p);
      await p.waitForTimeout(300);
    }
    assert.deepEqual(w.days, [[ID.ga, false]], "실패한 것은 다시, 성공하면 한 번");
    await p.setViewportSize({ width: 1024, height: 800 });
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await p.waitForTimeout(300);
    assert.deepEqual(w.days[1], [ID.ga, true], "PC 배치로 바뀌면 다시");
    await c.close();
  },
  async "처음 동의하면 게스트 쿠키만 골라 한 번 알리고, 실패해도 가입은 이어짐. 재동의 때는 안 보냄"() {
    const guest = (name, value) => ({ name, value, domain: "localhost", path: "/api/guest" });
    const KEY = "11111111-2222-4333-8444-555555555555";
    for (const down of [null, "stats_guest_signup"]) {
      reset({ terms: 0, down });
      const c = await open();
      await c.addCookies([guest("moa-guest-localtest1", KEY), guest("moa-guest-localtest2", "이상한값"), guest("other", KEY)].map((x) => ({ ...x, value: encodeURIComponent(x.value) })));
      const p = await go(c, "/signup/terms");
      await p.getByText("전체 동의").click();
      const [res] = await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/guest/signup")), btn(p, "다음").click()]);
      assert.equal(res.status(), 204);
      if (!down) assert.deepEqual(w.signups, [{ p_user: ID.ga, p_secrets: [KEY] }]);
      await p.waitForURL((u) => u.pathname !== "/signup/terms");
      await c.close();
    }
    reset({ terms: 1 });
    const c = await open();
    const p = await go(c, "/signup/terms");
    let calls = 0;
    p.on("request", (r) => r.url().includes("/api/guest/signup") && calls++);
    await p.getByText("이용약관 동의").click();
    await p.getByText("개인정보 수집·이용 동의").click();
    await btn(p, "동의하고 계속하기").click();
    await p.waitForURL((u) => u.pathname !== "/signup/terms");
    assert.equal(calls, 0);
    await c.close();
    // 로그인하지 않았거나 다른 사이트에서 부르면 아무 일도 안 함
    const post = (h) => fetch(base + "/api/guest/signup", { method: "POST", headers: h }).then((r) => r.status);
    w.signups = [];
    assert.deepEqual([await post({ origin: base, cookie: "moa-guest-localtest1=" + KEY }), await post({ origin: "https://evil.invalid", cookie: `moa-guest-localtest1=${KEY}; sb-localhost-auth-token=${cookie(ID.ga, "aal1").value}` })], [204, 204]);
    assert.deepEqual(w.signups, []);
  },
  async "좁은 화면부터 PC까지 가로로 넘치지 않음"() {
    layoutRows();
    await Promise.all(
      [320, 390, 768, 1280].map(async (width) => {
        const c = await open(ID.ga, { width, height: 844 });
        const p = await go(c, "/feedback");
        await body(p).waitFor();
        await fits(p, "form");
        await p.goto(base + "/feedback?tab=mine");
        await sees(p, "운영자 답변");
        await fits(p, "mine");
        const o = await open(ID.ops, { width, height: 844 });
        const a = await go(o, "/admin/feedback");
        await sees(a, "답변 희망");
        await fits(a, "admin");
        await a.getByRole("button", { name: /example/ }).first().click();
        await sees(a, "처리 상태");
        await fits(a, "admin-one");
        await p.goto(base + "/news");
        await p.getByRole("button", { name: /소식 1번/ }).click();
        await sees(p, "줄을 바꿔 쓴");
        await fits(p, "news");
        await a.goto(base + "/admin/news");
        await sees(a, "소식 1번");
        await fits(a, "admin-news");
        await a.getByRole("button", { name: /소식 1번/ }).click();
        await sees(a, "회원에게 보이는 모습");
        await fits(a, "admin-news-one");
        await o.close();
        await c.close();
      }),
    );
  },
};
const layoutRows = () => reset({ keys: ["feedback", "news"], news: [post(1, { help: "days", body: "## 바뀐 점\n" + "a".repeat(120) + "\n- 줄을 바꿔 쓴 소식" }), post(2, { kind: "notice", title: "a".repeat(40) }), post(3, { status: "draft", published_at: null })], rows: [row(3, { user_id: ID.ga }), row(2, { user_id: ID.ga, status: "done", kind: "pain", body: "https://example.invalid/" + "a".repeat(120) + "\n줄을 바꿔 쓴 의견이에요.", reply: "https://example.invalid/" + "b".repeat(120) }), row(1, { dup_of: 2, want_reply: false, status: "done" })] });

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
      if (process.env.DUMP) for (const p of browser.contexts().flatMap((c) => c.pages())) console.log("     화면", p.url(), JSON.stringify((await p.locator("body").innerText()).slice(0, 400)), JSON.stringify(w.calls));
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
