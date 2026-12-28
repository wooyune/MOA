// tests/session-browser.sh가 부름. 가짜 Supabase(메모리)와 빌드한 앱을 띄우고 크로미움으로 확인
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const API = 3990, APP = 3991, base = `http://localhost:${APP}`;
const CODE = "localtest1";
const only = process.argv[2];

// ── 가짜 서버 ─────────────────────────────────────────────
const NAMES = { A: "가람", B: "바다" };
const id = (n) => `f0000000-0000-4000-8000-00000000000${n === "A" ? 1 : 2}`;
const nameOf = (uid) => (uid === id("A") ? "A" : uid === id("B") ? "B" : null);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const userRow = (n) => ({ id: id(n), aud: "authenticated", role: "authenticated", email: `${n}@fake.test`.toLowerCase(), app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z", identities: [] });
const session = (n) => ({ access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id(n), role: "authenticated", aud: "authenticated", exp: 4000000000, iat: 1700000000, session_id: n })}.c2ln`, token_type: "bearer", expires_in: 999999, expires_at: 4000000000, refresh_token: "r" + n, user: userRow(n) });
const cookie = (n) => ({ name: "sb-localhost-auth-token", value: "base64-" + b64(session(n)), domain: "localhost", path: "/" });
const unread = { A: 5, B: 0 };
/** 고장: { path, who, wait(약속) | down } */
let faults = [];
const guestCalls = [];
/** 운영 DB에 0043이 없을 때처럼 늘 404 */
let featureCalls = 0;
/** 앱을 열 때 기록을 켠 회원 */
const turnedOn = [];
/** 기기 등록: endpoint → 회원. 보안 규칙처럼 남의 줄은 못 고치고 못 지움 */
const devices = new Map();
const tables = {
  profiles: (n) => [{ id: id(n), nickname: NAMES[n], tag: n === "A" ? "0001" : "0002", avatar_url: null, kakao_nickname: null }],
  user_settings: (n) => [{ user_id: id(n), routine: null, routine_offline: null, apply_events: true, visibility: "busy", notify: { home_guide: false, member_guide: false, host_guide: false }, terms_version: 2, terms_agreed_at: "2026-01-01T00:00:00Z", push_asked: true, default_category_name: null, records_enabled: n === "A", records_paused_at: null, records_gaps: [], records_synced_at: null }],
};
/** 조율 중인 시험 모임방: 방장 바다, 멤버 가람(응답함) */
const ROOM = "f1000000-0000-4000-8000-000000000001";
const kst = (n) => new Date(Date.now() + 9 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const member = (n) => ({ room_id: ROOM, user_id: id(n), joined_at: `2026-01-01T0${n === "B" ? 0 : 1}:00:00Z`, submitted_at: "2026-01-02T00:00:00Z", prefilled: false, via_link: true, confirm_seen_at: null, join_prompt: null, seen_at: "2026-01-01T02:00:00Z", linked_at: "2026-01-02T00:00:00Z", apply_events: true, response_rev: 1, reminded_at: null, profiles: tables.profiles(n)[0] });
tables.rooms = () => [{ id: ROOM, name: "시험 모임", game: "시험", playtime_min: 180, range_start: kst(0), range_end: kst(27), min_members: null, capacity: 2, host_id: id("B"), invite_code: CODE, created_at: "2026-01-01T00:00:00Z", kept: false, deadline_notified_at: null, confirmed_date: null, confirmed_start: null, ended_at: null, pref_start: null, pref_end: null, use_time: true, meet_mode: "online", allow_guests: true, room_guests: [], room_members: [member("B"), member("A")] }];
const rpcs = {
  login_email: (_, b) => Object.keys(NAMES).map((n) => (NAMES[n] === b.p_nick ? userRow(n).email : null)).find(Boolean) ?? null,
  invite_preview: (n) => ({ status: "ok", room_id: "f1000000-0000-4000-8000-000000000001", is_member: false, name: "시험 모임", game: "시험", inviter: "다온", meet_mode: "online", member_count: 1, guest_open: true, guest_return: false, playtime: 180, range_start: "2030-01-01", range_end: "2030-01-31", viewer: n }),
  nickname_available: () => true,
  records_resume: (n) => (turnedOn.push(n), { skipped: false, added: 0, removed: 0, gone: 0 }),
};
const server = http.createServer((q, s) => {
  let raw = "";
  q.on("data", (c) => (raw += c));
  q.on("end", async () => {
    const cors = { "access-control-allow-origin": q.headers.origin ?? "*", "access-control-allow-headers": q.headers["access-control-request-headers"] ?? "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
    const send = (code, o, h = {}) => {
      s.writeHead(code, { "content-type": "application/json", ...cors, ...h });
      s.end(q.method === "HEAD" ? undefined : JSON.stringify(o));
    };
    if (q.method === "OPTIONS") return send(200, {});
    const path = q.url.split("?")[0];
    let me = null;
    try {
      me = nameOf(JSON.parse(Buffer.from(q.headers.authorization.split(".")[1], "base64url")).sub);
    } catch {}
    for (const f of faults) {
      if (!path.includes(f.path) || (f.who && f.who !== me)) continue;
      if (f.wait) await f.wait;
      if (f.down) return send(500, { code: "XX000", message: "local down" });
    }
    const body = raw ? JSON.parse(raw) : {};
    if (path === "/auth/v1/user") return me ? send(200, userRow(me)) : send(401, { msg: "no" });
    if (path === "/auth/v1/token") return send(200, session(body.email?.startsWith("a@") ? "A" : "B"));
    if (path === "/auth/v1/logout") return send(204, {});
    if (path === "/rest/v1/rpc/my_features") return featureCalls++, send(404, { code: "PGRST202", message: "no function" });
    if (path.startsWith("/rest/v1/rpc/")) return send(200, rpcs[path.slice(13)]?.(me, body) ?? null);
    if (!path.startsWith("/rest/v1/")) return send(404, {});
    const table = path.slice(9);
    if (table === "push_subscriptions") {
      if (q.method === "DELETE") {
        const e = new URL(q.url, "http://x").searchParams.get("endpoint")?.slice(3);
        if (me && devices.get(e) === me) devices.delete(e);
        return send(200, []);
      }
      if (!me || nameOf(body.user_id) !== me || (devices.get(body.endpoint) ?? me) !== me) return send(403, { code: "42501", message: "rls" });
      devices.set(body.endpoint, me);
      return send(201, []);
    }
    if (q.method === "HEAD") return send(200, null, { "content-range": `*/${table === "notifications" ? unread[me] : 0}` });
    // 남의 id로 물으면 보안 규칙처럼 빈 답
    const asked = /(?:id|user_id)=eq\.([\w-]+)/.exec(q.url)?.[1];
    send(200, me && tables[table] && (!asked || asked === id(me) || asked === ROOM) ? tables[table](me) : []);
  });
});

// ── 도우미 ────────────────────────────────────────────────
let browser;
const RETRY = "내 정보를 불러오지 못했어요";
const open = async (n) => {
  const c = await browser.newContext({ viewport: { width: 1024, height: 800 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  if (n) await c.addCookies([cookie(n)]);
  return c;
};
const go = async (c, path) => {
  const p = await c.newPage();
  p.setDefaultTimeout(8000);
  await p.goto(base + path);
  return p;
};
const sees = (p, text) => p.getByText(text).first().waitFor();
const text = (p) => p.locator("body").innerText();
const none = async (p, re) => assert.doesNotMatch(await text(p), re);
const btn = (p, name) => p.getByRole("button", { name });
const login = async (p, n) => {
  await p.getByLabel("닉네임").fill(NAMES[n]);
  await p.getByLabel("비밀번호", { exact: true }).fill("password1");
  await p.locator("form").getByRole("button", { name: "로그인" }).click();
};
const logout = async (p) => {
  await btn(p, "로그아웃").first().click();
  await p.getByRole("dialog").getByRole("button", { name: "로그아웃" }).click();
  await p.waitForURL(/\/login/);
};
/** 같은 브라우저의 다른 탭에서 계정을 바꿈: 로그아웃 → 다른 계정으로 로그인 (탭끼리의 소식은 Supabase가 보냄) */
const switchInOtherTab = async (c, n) => {
  const t = await go(c, "/me");
  await logout(t);
  await login(t, n);
  return t;
};
const gate = () => {
  let done;
  const wait = new Promise((r) => (done = r));
  return { wait, done };
};
const bell = (p) => p.getByRole("link", { name: "알림, 안 읽은 알림 있음" });

// ── 확인 ─────────────────────────────────────────────────
/** 알림을 허락한 기기. 진짜 푸시 서버 대신 등록 하나를 localStorage에 둠(새로 고쳐도 남음) */
const pushDevice = (c) =>
  c.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    const KEY = "test-push";
    const sub = (endpoint) => ({ endpoint, options: {}, toJSON: () => ({ endpoint, keys: { p256dh: "x", auth: "y" } }), unsubscribe: async () => (localStorage.removeItem(KEY), true) });
    const manager = {
      getSubscription: async () => (localStorage.getItem(KEY) ? sub(localStorage.getItem(KEY)) : null),
      subscribe: async () => {
        if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, "https://device.invalid/" + crypto.randomUUID());
        return sub(localStorage.getItem(KEY));
      },
    };
    Object.defineProperty(ServiceWorkerRegistration.prototype, "pushManager", { get: () => manager });
  });
const device = (p) => p.evaluate(() => localStorage.getItem("test-push"));
const until = async (f, what) => {
  for (let i = 0; i < 80; i++) {
    if (await f()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail(what);
};

const T = {
  async "로그아웃하면 이 기기의 푸시 등록이 없어지고, 다음 사람 것으로 새로 등록됨"() {
    // 다른 기기의 A 등록은 그대로여야 함
    devices.clear();
    devices.set("https://device.invalid/other", "A");
    const c = await open("A");
    await pushDevice(c);
    const p = await go(c, "/me");
    await until(async () => devices.get(await device(p)) === "A", "A 등록");
    const old = await device(p);
    await logout(p);
    assert.equal(await device(p), null, "브라우저 등록이 남음");
    assert.deepEqual([...devices], [["https://device.invalid/other", "A"]]);
    await login(p, "B");
    await until(async () => devices.get(await device(p)) === "B", "B 등록");
    assert.notEqual(await device(p), old);
    // 서버에서 못 지워도 브라우저 등록은 풀려 앞사람 알림이 뜨지 않음
    await p.waitForURL((u) => u.pathname !== "/login");
    await p.goto(base + "/me");
    faults = [{ path: "/push_subscriptions", down: true }];
    await logout(p);
    assert.equal(await device(p), null);
    await c.close();
  },
  async "예전에 앞사람 등록이 남은 기기도 다음 로그인 때 풀림"() {
    devices.clear();
    const c = await open("B");
    await pushDevice(c);
    await c.addInitScript(() => localStorage.getItem("seeded") || (localStorage.setItem("seeded", "1"), localStorage.setItem("test-push", "https://device.invalid/left-by-A")));
    devices.set("https://device.invalid/left-by-A", "A");
    const p = await go(c, "/me");
    await until(async () => devices.get(await device(p)) === "B", "B로 새로 등록");
    assert.notEqual(await device(p), "https://device.invalid/left-by-A");
    await c.close();
  },
  async "기록은 모두에게 늘 보이고, 꺼져 있던 회원은 앱을 열 때 켜짐"() {
    turnedOn.length = 0;
    const c = await open("B"), p = await go(c, "/me"); // B는 records_enabled: false
    await sees(p, "바다#0002");
    await until(async () => turnedOn.includes("B"), "B의 기록 켜기");
    await none(p, /기록 모아보기/);
    await p.getByRole("link", { name: "기록", exact: true }).first().click();
    await p.waitForURL(base + "/records");
    await sees(p, "나만의 기록을 모아보세요");
    await btn(p, "카테고리 연결하기").click();
    await sees(p, "어떤 일정을 모을까요?");
    await p.setViewportSize({ width: 320, height: 640 });
    await p.goto(base + "/");
    const tabs = p.locator("[data-bottom-tab] a");
    await tabs.first().waitFor();
    assert.deepEqual((await tabs.allInnerTexts()).map((t) => t.trim()), ["홈", "모임방", "기록", "친구"]);
    await c.close();
    const a = await open("A"); // 이미 켜진 회원은 다시 부르지 않음
    await sees(await go(a, "/me"), "가람#0001");
    assert.ok(!turnedOn.includes("A"));
    await a.close();
  },
  async "계정 A→B 뒤 B의 프로필·설정 조회 실패: A 것이 남지 않고 재시도, 복구되면 B"() {
    for (const path of ["/profiles", "/user_settings"]) {
      faults = [];
      const c = await open("A"), p = await go(c, "/me");
      await sees(p, "가람#0001");
      await bell(p).waitFor();
      faults = [{ path, who: "B", down: true }];
      const other = await switchInOtherTab(c, "B");
      for (const t of [p, other]) {
        await sees(t, RETRY);
        await none(t, /가람|a@fake/);
        assert.equal(await bell(t).count(), 0, "A의 알림 점");
      }
      faults = [];
      await p.bringToFront();
      await btn(p, "다시 시도").click().catch(() => {}); // 돌아올 때 스스로 다시 읽어 버튼이 먼저 없어질 수 있음
      await p.waitForFunction(() => !document.body.innerText.includes("불러오지 못했어요"));
      await p.goto(base + "/me");
      await sees(p, "바다#0002");
      await none(p, /가람/);
      await c.close();
    }
  },
  async "전환 중 늦게 끝난 A의 요청이 B를 덮지 않음"() {
    const c = await open("A"), p = await go(c, "/me");
    await sees(p, "가람#0001");
    const slow = gate();
    faults = [{ path: "/profiles", who: "A", wait: slow.wait }, { path: "/notifications", who: "A", wait: slow.wait }];
    await p.evaluate(() => window.dispatchEvent(new Event("focus"))); // A의 알림 수
    await p.evaluate(() => new BroadcastChannel("sb-localhost-auth-token").postMessage({ event: "SIGNED_IN", session: null })); // A를 다시 읽기 시작
    const t = await go(c, "/login");
    await c.addCookies([cookie("B")]);
    await t.reload();
    await t.goto(base + "/me");
    await sees(t, "바다#0002");
    await p.evaluate(() => window.dispatchEvent(new Event("pageshow"))); // 소식 없이 저장된 로그인만 바뀐 탭
    slow.done();
    await sees(p, "바다#0002");
    await p.waitForTimeout(600);
    for (const x of [p, t]) {
      await none(x, /가람/);
      assert.equal(await bell(x).count(), 0);
    }
    await c.close();
  },
  async "로그인한 회원의 초대 링크: 서버 오류면 재시도, 로그인·가입·게스트 버튼 없음"() {
    for (const path of ["/profiles", "/user_settings", "/auth/v1/user"]) {
      // 인증 서버 장애는 앱 서버의 로그인 확인과 겹치지 않게 화면을 연 뒤에
      faults = [{ path, down: true }];
      const c = await open("A"), p = await go(c, "/invite/" + CODE);
      await sees(p, RETRY);
      await none(p, /로그인하고 참여|가입하기|게스트/);
      faults = [];
      await btn(p, "다시 시도").click();
      await btn(p, "참여하기").waitFor();
      await none(p, /로그인하고 참여|게스트로/);
      await c.close();
    }
  },
  async "실제 비회원의 초대 링크: 서버 장애와 상관없이 로그인·가입·게스트 참여"() {
    for (const down of [false, true]) {
      faults = down ? [{ path: "/profiles", down: true }, { path: "/auth/v1/user", down: true }] : [];
      const c = await open(null), p = await go(c, "/invite/" + CODE);
      await btn(p, "로그인하고 참여하기").waitFor();
      await btn(p, /가입하기/).waitFor();
      await p.route("**/api/guest", (r) => {
        guestCalls.push(r.request().postDataJSON());
        return r.fulfill({ status: 409, contentType: "application/json", body: '{"error":"duplicate"}' });
      });
      await btn(p, "게스트로 참여하기").click();
      await btn(p, "개인정보 처리방침 보기").click();
      await p.getByRole("dialog").getByText("처리하는 개인정보").first().waitFor();
      await p.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
      await p.getByLabel("닉네임").fill("손님");
      await p.evaluate(() => window.dispatchEvent(new Event("focus")));
      await p.locator("form button[type=submit]").click();
      await sees(p, "이 방에서 이미 쓰는 닉네임이에요");
      assert.equal(await p.getByLabel("닉네임").inputValue(), "손님");
      assert.deepEqual([guestCalls.at(-1).action, guestCalls.at(-1).name], ["join", "손님"]);
      await c.close();
    }
  },
  async "초대 화면을 열어 둔 채 다른 탭에서 로그인·로그아웃하면 그 상태로 바뀜"() {
    const c = await open(null), p = await go(c, "/invite/" + CODE);
    await btn(p, "로그인하고 참여하기").waitFor();
    const t = await go(c, "/login");
    await login(t, "B");
    await btn(p, "참여하기").and(p.getByText("참여하기", { exact: true })).waitFor();
    await t.waitForURL(base + "/");
    await t.goto(base + "/me");
    await logout(t);
    await btn(p, "로그인하고 참여하기").waitFor();
    await c.close();
  },
  async "기존 회원의 일시적 장애: 보던 화면은 그대로, 처음부터 실패했으면 재시도로 복구"() {
    const c = await open("A"), p = await go(c, "/me");
    await sees(p, "가람#0001");
    faults = [{ path: "/profiles", down: true }, { path: "/user_settings", down: true }];
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await p.waitForTimeout(500);
    await sees(p, "가람#0001");
    await none(p, new RegExp(RETRY));
    await p.reload();
    await sees(p, RETRY);
    faults = [];
    await p.evaluate(() => window.dispatchEvent(new Event("online"))); // 인터넷이 돌아오면 누르지 않아도
    await sees(p, "가람#0001");
    await c.close();
  },
  async "가입·로그인 화면: 못 읽었으면 재시도 (약관·빈 로그인 칸 대신)"() {
    for (const path of ["/signup/terms", "/signup/nickname", "/signup/routine", "/login"]) {
      faults = [{ path: "/user_settings", down: true }];
      const c = await open("A"), p = await go(c, path);
      await sees(p, RETRY);
      faults = [];
      await btn(p, "다시 시도").click();
      await p.waitForFunction(() => !document.body.innerText.includes("불러오지 못했어요"));
      await c.close();
    }
    faults = [{ path: "/rpc/login_email", down: true }];
    const c = await open(null), p = await go(c, "/login");
    await login(p, "A");
    await sees(p, "연결하지 못했어요");
    await none(p, /맞지 않아요/);
    await c.close();
  },
  async "로그인과 로그아웃 반복: 매번 그 사람 것만, 서버에 못 닿아도 이 기기에서는 로그아웃"() {
    const c = await open(null), p = await go(c, "/login");
    for (const [i, n] of ["A", "B", "A", "B"].entries()) {
      await login(p, n);
      await p.waitForURL((u) => u.pathname !== "/login");
      await p.goto(base + "/me");
      await sees(p, `${NAMES[n]}#000${n === "A" ? 1 : 2}`);
      await none(p, new RegExp(NAMES[n === "A" ? "B" : "A"]));
      if (n === "A") await bell(p).waitFor();
      else assert.equal(await bell(p).count(), 0);
      faults = i > 1 ? [{ path: "/auth/v1/logout", down: true }] : [];
      await logout(p);
      faults = [];
      await p.getByLabel("닉네임").waitFor();
      assert.equal((await c.cookies()).filter((k) => k.name.startsWith("sb-") && k.value).length, 0, "로그인 쿠키가 남음");
      await none(p, new RegExp(NAMES[n]));
    }
    await c.close();
  },
  async "도움말: ⋯ 메뉴·찾기·주소의 #·화면 안 버튼, 갈 곳까지"() {
    const c = await open("A"), p = await go(c, "/");
    await btn(p, "메뉴").click();
    await p.getByRole("menuitem", { name: "도움말" }).click();
    await p.waitForURL(base + "/help");
    await p.getByLabel("도움말 찾기").fill("여러날");
    await btn(p, "여러 날을 한 번에 바꾸려면요?").click();
    await sees(p, "아래 [선택한 N일에 적용]을 눌러야 저장돼요.");
    await p.getByLabel("도움말 찾기").fill("zzz");
    await sees(p, "찾는 도움말이 없어요");
    await btn(p, "전체 보기").click();
    await btn(p, "모임 가능일 열기").click();
    await p.waitForURL(base + "/");
    await p.getByRole("tab", { name: "모임 가능일", selected: true }).waitFor();
    // 화면 안 버튼 → 시트 → 전체 도움말의 그 항목
    await btn(p, "여러 날 도움말").click();
    const sheet = p.getByRole("dialog");
    await sheet.getByText("[모임 가능일]에서 [여러 날 선택]을 눌러요.").waitFor();
    await sheet.getByRole("button", { name: "도움말 모두 보기" }).click();
    await p.waitForURL(/\/help/);
    await p.locator('button[aria-expanded="true"]', { hasText: "여러 날을 한 번에" }).waitFor();
    // 갈 곳을 열었다 뒤로 오면 #가 아니라 마지막에 펼친 항목 그대로
    await btn(p, "휴대폰 알림이 안 와요").click();
    await btn(p, "내 정보 열기").click();
    await p.waitForURL(base + "/me");
    await p.goBack();
    await p.locator('button[aria-expanded="true"]', { hasText: "휴대폰 알림이 안 와요" }).waitFor();
    await p.waitForTimeout(300);
    assert.equal(await p.locator('main button[aria-expanded="true"]:visible', { hasText: "여러 날을" }).count(), 0, "예전 #로 되돌아감");
    // [모임 가능일]을 보던 홈도 기록의 [원본 일정 보기]로 오면 [내 일정]
    await p.goto(base + "/?avail=1");
    await p.getByRole("tab", { name: "모임 가능일", selected: true }).waitFor();
    await p.evaluate(() => window.next.router.push("/help"));
    await p.waitForURL(base + "/help");
    await p.evaluate(() => window.next.router.push("/?date=2030-01-05"));
    await p.getByRole("tab", { name: "내 일정", selected: true }).waitFor();
    // 앞에서 연 항목이 있어도 #가 이김. 모르는 #는 아무것도 펼치지 않음
    await p.goto(base + "/help#push");
    await p.locator('button[aria-expanded="true"]', { hasText: "휴대폰 알림이 안 와요" }).waitFor();
    const q = await go(c, "/help#zzz");
    await btn(q, "휴대폰 알림이 안 와요").waitFor();
    assert.equal(await q.locator('main button[aria-expanded="true"]').count(), 0);
    await c.close();
  },
  async "모임방 도움말: 응답을 고치던 중에 열었다 닫아도 고친 값이 남음"() {
    const c = await open("A"), p = await go(c, "/rooms/" + ROOM);
    await btn(p, "응답 도움말").click();
    await btn(p.getByRole("dialog"), "도움말 모두 보기").waitFor();
    await p.keyboard.press("Escape");
    await btn(p, "내 응답 수정").first().click();
    await btn(p, /^불가능/).first().click();
    await sees(p, "아직 저장 전이에요");
    const save = p.getByRole("button", { name: /저장/ });
    const before = await save.last().innerText();
    await btn(p, "도움말").click();
    const sheet = p.getByRole("dialog");
    await sheet.getByText("[홈 기준으로 되돌리기]").waitFor();
    assert.equal(await btn(sheet, "도움말 모두 보기").count(), 0, "고치던 화면을 떠나는 버튼");
    await btn(sheet, "닫기").click();
    assert.equal(await save.last().innerText(), before);
    assert.ok(await save.last().isEnabled());
    // 뒤로 가면 여전히 버릴지 물음
    await btn(p, "뒤로").first().click();
    await sees(p, "바꾼 내용을 버릴까요?");
    await c.close();
  },
  async "기능 공개 함수가 DB에 없어도 홈과 ⋯ 메뉴가 그대로"() {
    featureCalls = 0;
    const c = await open("A");
    const p = await go(c, "/");
    await until(async () => featureCalls > 0, "기능 공개를 묻지 않음");
    await btn(p, "메뉴").click();
    assert.deepEqual(await p.getByRole("menuitem").allInnerTexts(), ["카테고리 관리", "평소 플레이 가능 시간", "도움말"]);
    assert.equal(await p.getByText("못했어요").count(), 0);
    await c.close();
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
    faults = [];
    const t = Date.now();
    try {
      await run();
      console.log(`ok   ${name} (${Date.now() - t}ms)`);
    } catch (e) {
      bad++;
      console.log(`실패 ${name}\n     ${String(e.message).split("\n").slice(0, 9).join("\n     ")}`);
      if (process.env.DUMP) for (const p of browser.contexts().flatMap((c) => c.pages())) console.log("     화면", p.url(), JSON.stringify((await text(p)).slice(0, 200)));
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
