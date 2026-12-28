// tests/session-browser.sh가 부름. 가짜 Supabase(메모리)로 모임방 완성도(재조율 요청 · 모임 안내 · 확정 뒤 바꾸기 · 다음 모임 · 회차 · 내보내기), 내 그룹, 플레이 통계를 확인. 운영에 접속하지 않음
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import http from "node:http";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const API = 3990, APP = 3991, base = `http://localhost:${APP}`;
const only = process.argv[2];

// ── 가짜 서버 ─────────────────────────────────────────────
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const U = (n) => `f0000000-0000-4000-8000-00000000000${n}`;
const R = (n) => `a0000000-0000-4000-8000-00000000000${n}`;
const [HOST, GA, NA, DA] = [U(1), U(2), U(3), U(4)];
const NICK = { [HOST]: "이음", [GA]: "가람", [NA]: "나루", [DA]: "다온" };
const day = (n) => new Date(Date.now() + 9 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const label = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
const profile = (id) => ({ id, nickname: NICK[id], tag: "0001", avatar_url: null, kakao_nickname: null });
let w;
const room = (n, o = {}, who = [HOST, GA, NA]) => ({
  id: R(n), name: "금요일 크툴루", game: "안개 속 저택", playtime_min: 240, range_start: day(0), range_end: day(30), min_members: null, capacity: who.length, host_id: HOST, invite_code: `code-000${n}`, created_at: `2026-0${n}-01T00:00:00Z`, kept: false, deadline_notified_at: null,
  confirmed_date: null, confirmed_start: null, confirmed_at: null, ended_at: null, series_id: null, episode: null, pref_start: null, pref_end: null, use_time: true, meet_mode: "online", allow_guests: true, room_guests: [], ...o,
  room_members: who.map((id, i) => ({ room_id: R(n), user_id: id, joined_at: `2026-01-0${i + 1}T00:00:00Z`, submitted_at: "2026-01-02T00:00:00Z", prefilled: false, via_link: false, confirm_seen_at: "2026-01-02T00:00:00Z", join_prompt: null, seen_at: "2026-01-02T00:00:00Z", linked_at: null, apply_events: true, response_rev: 1, reminded_at: null, profiles: profile(id) })),
});
const avail = (r, who, d, from, to) => ({ id: `${r}${who}${d}`, room_id: r, user_id: who, date: d, start_min: from, end_min: to, kind: "free" });
const friend = (a, b) => ({ id: 1, requester: a, addressee: b, status: "accepted", created_at: "2026-01-01T00:00:00Z", req: profile(a), add: profile(b) });
const reset = (o = {}) => (w = { notify: { host_guide: false, member_guide: false, home_guide: false, offline_routine: false }, guestDone: true, calls: [], down: null, rooms: [], availability: [], recheck_requests: [], room_info: [], events: [], friendships: [], record_groups: [], notifications: [], record_collections: [], record_works: [], record_plays: [], categories: [], ...o });
reset();
const user = (id) => ({ id, aud: "authenticated", role: "authenticated", email: "x@fake.test", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z", identities: [] });
const session = (id) => ({ access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, role: "authenticated", aud: "authenticated", aal: "aal1", exp: 4000000000, iat: 1700000000, session_id: id })}.c2ln`, token_type: "bearer", expires_in: 999999, expires_at: 4000000000, refresh_token: "r", user: user(id) });
const special = {
  profiles: (id) => [profile(id)],
  user_settings: (id) => [{ user_id: id, routine: [{ days: [0, 1, 2, 3, 4, 5, 6], start_min: 0, end_min: 1440, active: true }], routine_offline: null, apply_events: true, visibility: "busy", notify: w.notify, terms_version: 2, terms_agreed_at: "2026-01-01T00:00:00Z", push_asked: true, default_category_name: null, records_enabled: true, records_paused_at: null, records_gaps: [], records_synced_at: null }],
  room_members: () => [],
};
const rpcs = {
  my_features: () => ({ keys: [], news: 0 }),
  room_busy: () => [],
  records_sync: () => ({ skipped: true, added: 0, removed: 0, gone: 0 }),
  records_requests: () => ({ incoming: [], outgoing: [] }),
  send_recheck: (_, b) => {
    for (const u of b.p_who) w.recheck_requests.push({ id: `q${w.recheck_requests.length}`, room_id: b.p_room, user_id: u, guest_id: null, date: b.p_date, start_min: b.p_start, playtime_min: 240, status: "pending", created_at: new Date().toISOString() });
    return b.p_who.length;
  },
  answer_recheck: (_, b) => ((w.recheck_requests.find((q) => q.id === b.p_id).status = b.p_answer), null),
  cancel_recheck: (_, b) => ((w.recheck_requests.find((q) => q.id === b.p_id).status = "closed"), null),
  set_room_info: (_, b) => {
    w.room_info = [{ room_id: b.p_room, links: [], ...b.p_info }];
    return b.p_notify ? 2 : 0;
  },
  change_confirmed: (_, b) => (Object.assign(w.rooms.find((r) => r.id === b.p_room), { confirmed_date: b.p_date, confirmed_start: b.p_start }), null),
  create_room: (_, b) => (w.rooms.push(room(9, { name: b.p_name, game: b.p_game, capacity: b.p_capacity }, [HOST])), R(9)),
  set_room_series: () => 1,
  invite_preview: () => ({ status: "ok", name: "금요일 크툴루", game: "안개 속 저택", room_id: R(1), is_member: false, inviter: "이음", member_count: 1, guest_open: true, guest_return: !!w.back, playtime: 240, meet_mode: "online", range_start: day(0), range_end: day(30) }),
  // 게스트 서버(app/api/guest)가 부름
  guest_access: () => ({
    session: "f0000000-0000-4000-8000-0000000000aa", recovery: w.recovery ?? null, me: "g1", busy: [], avail: [], members: [{ id: HOST, name: "이음", submitted: true, host: true }], guests: [{ id: "g1", nickname: "손님", joined_at: "2026-01-01T00:00:00Z", submitted_at: w.guestDone ? "2026-01-01T00:00:00Z" : null, slots: [] }],
    room: { ...room(1), room_members: undefined, room_guests: undefined }, info: w.room_info[0] ?? null, asks: w.recheck_requests.filter((q) => q.status === "pending").map(({ id, date, start_min, playtime_min, status }) => ({ id, date, start_min, playtime_min, status })),
  }),
  guest_recheck: (_, b) => ((w.recheck_requests.find((q) => q.id === b.p_id).status = b.p_answer), null),
  invite_friends: (_, b) => b.p_users.length,
  invite_past_members: (_, b) => b.p_users.length,
};
const match = (row, q) =>
  [...q].every(([k, v]) => {
    if (["select", "order", "limit", "offset", "or"].includes(k) || !(k in row)) return true;
    const [op, ...rest] = v.split(".");
    const x = rest.join(".");
    if (op === "eq") return String(row[k]) === x;
    if (op === "is") return x === "null" ? row[k] == null : true;
    if (op === "not") return x === "is.null" ? row[k] != null : true;
    if (op === "gt") return String(row[k]) > x;
    return true;
  });
const server = http.createServer((q, s) => {
  let raw = "";
  q.on("data", (c) => (raw += c));
  q.on("end", () => {
    const cors = { "access-control-allow-origin": q.headers.origin ?? "*", "access-control-allow-headers": q.headers["access-control-request-headers"] ?? "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
    const send = (code, o, h = {}) => {
      s.writeHead(code, { "content-type": "application/json", "x-supabase-api-version": "2024-01-01", ...cors, ...h });
      s.end(q.method === "HEAD" || code === 204 ? undefined : JSON.stringify(o));
    };
    if (q.method === "OPTIONS") return send(200, {});
    const url = new URL(q.url, "http://x");
    let me = null;
    try {
      me = JSON.parse(Buffer.from(q.headers.authorization.split(".")[1], "base64url")).sub;
    } catch {}
    const body = raw ? JSON.parse(raw) : {};
    if (url.pathname === "/auth/v1/user") return me ? send(200, user(me)) : send(401, { msg: "no" });
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.slice(13);
      w.calls.push([name, body]);
      if (w.down === name) return send(500, { code: "XX000", message: "x" });
      return send(200, rpcs[name]?.(me, body) ?? null);
    }
    const table = url.pathname.slice(9);
    let list = (special[table]?.(me) ?? w[table] ?? []).filter((r) => match(r, url.searchParams));
    // 받은 사람은 자기 요청만, 방장은 모두 (서버 보안 규칙과 같게)
    if (table === "recheck_requests") list = list.filter((r) => me === HOST || r.user_id === me);
    if (q.method === "HEAD") return send(200, null, { "content-range": `*/${list.length}` });
    if (q.method === "POST") {
      const row = { id: `new${w[table]?.length ?? 0}`, ...body };
      w[table]?.push(row);
      w.calls.push([`insert:${table}`, body]);
      list = [row];
    }
    if (q.method === "PATCH" && table === "user_settings" && body.notify) w.notify = body.notify;
    if (q.method === "PATCH") list.forEach((r) => Object.assign(r, body));
    if (/pgrst\.object/.test(q.headers.accept ?? "")) return list.length ? send(200, list[0]) : send(406, { code: "PGRST116", message: "none", details: "0 rows" });
    send(200, list);
  });
});

// ── 도우미 ────────────────────────────────────────────────
let browser;
const open = async (id = HOST, wide = false) => {
  const c = await browser.newContext({ viewport: wide ? { width: 1280, height: 900 } : { width: Number(process.env.VW ?? 390), height: 844 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, locale: "ko-KR", timezoneId: "Asia/Seoul", acceptDownloads: true });
  if (id) await c.addCookies([{ name: "sb-localhost-auth-token", value: "base64-" + b64(session(id)), domain: "localhost", path: "/" }]);
  if (w.guestDone) await c.addInitScript(() => localStorage.setItem("moa:guest-guide", "1"));
  return c;
};
const go = async (c, path) => {
  const p = await c.newPage();
  p.setDefaultTimeout(8000);
  await p.goto(base + path);
  return p;
};
const sees = (p, t) => p.getByText(t).first().waitFor();
const btn = (p, name) => p.getByRole("button", { name }).first();
const call = (name) => w.calls.filter(([n]) => n === name).at(-1)?.[1];
const fits = async (p, what) => {
  const { width } = p.viewportSize();
  await p.waitForTimeout(450);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${what} 가로로 넘침`);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${what}-${width >= 768 ? "PC" : "휴대폰"}.png` });
};
// 나루만 day(3) 저녁이 안 됨
const talking = () => ({
  rooms: [room(1)],
  availability: [HOST, GA, NA].flatMap((u) => [2, 3, 4].filter((n) => u !== NA || n === 4).map((n) => avail(R(1), u, day(n), 1140, 1440))),
});
const confirmed = (o = {}, who) => ({ rooms: [room(1, { confirmed_date: day(3), confirmed_start: 1320, confirmed_at: "2026-01-05T00:00:00Z", ...o }, who)], events: [{ id: "m1", user_id: HOST, kind: "meeting", title: "금요일 크툴루", date: day(3), start_min: 1320, end_min: 1560, repeat_days: null, repeat_until: null, exceptions: null, meeting_room_id: R(1), meeting: { name: "금요일 크툴루", game: "안개 속 저택", playtime: 240, members: [] } }] });
const INFO = { place: "디스코드 음성 채널 2번", links: [{ url: "https://discord.gg/example", name: null }], cost: null, bring: "캐릭터 시트, 주사위", notice: "시작 10분 전까지 들어와 주세요." };

const T = {
  async "방장이 어려운 사람에게 그 시간을 묻고, 취소할 수 있음"() {
    for (const wide of [false, true]) {
      reset(talking());
      const c = await open(HOST, wide);
      const p = await go(c, `/rooms/${R(1)}`);
      await p.getByText(label(day(3))).first().click();
      await btn(p, /나루.*이날 되는지 물어보기/).click();
      await sees(p, "답이 오기 전까지 응답은 바뀌지 않고");
      await fits(p, "재조율-물어보기");
      await btn(p, "1명에게 물어보기").click();
      await sees(p, "1명에게 물어봤어요");
      const sent = call("send_recheck");
      assert.deepEqual([sent.p_date, sent.p_start, sent.p_who], [day(3), 1140, [NA]]);
      await sees(p, "나루님 · 답을 기다려요");
      await fits(p, "재조율-방장");
      await btn(p, "나루님에게 보낸 요청 취소").click();
      await sees(p, "요청을 취소했어요");
      assert.equal(await p.getByText("나루님 · 답을 기다려요").count(), 0);
      await c.close();
    }
  },
  async "받은 사람은 카드에서 답하고, 답하기 전에는 응답이 바뀌지 않음"() {
    reset({ ...talking(), recheck_requests: [{ id: "q0", room_id: R(1), user_id: NA, guest_id: null, date: day(3), start_min: 1140, playtime_min: 240, status: "pending", created_at: "2026-01-01T00:00:00Z" }] });
    const c = await open(NA);
    const p = await go(c, `/rooms/${R(1)}`);
    await sees(p, "이음님이 이때 되는지 다시 물었어요");
    await fits(p, "재조율-받은사람");
    await btn(p, "다른 시간 고르기").click();
    await sees(p, "내 응답 수정");
    await p.goBack();
    assert.equal(call("answer_recheck"), undefined);
    await btn(p, "돼요").click();
    await sees(p, "에 된다고 답했어요");
    assert.deepEqual(call("answer_recheck"), { p_id: "q0", p_answer: "yes" });
    await p.getByText("이때 되는지 다시 물었어요").waitFor({ state: "detached" });
    await c.close();
  },
  async "확정 뒤 모임 안내를 적고, 확정한 채로 시간을 바꿈"() {
    for (const wide of [false, true]) {
      reset(confirmed());
      const c = await open(HOST, wide);
      const p = await go(c, `/rooms/${R(1)}`);
      await btn(p, /모임 안내 적기/).click();
      await p.getByLabel("장소").fill(INFO.place);
      assert.equal(await p.getByLabel("링크 주소").count(), 0, "입력칸은 [링크 추가]를 눌러야 나옴");
      await btn(p, "링크 추가").click();
      await p.getByLabel("링크 주소").fill("discord.gg/example");
      await p.getByLabel("준비물").fill(INFO.bring);
      await p.getByLabel("공지").fill(INFO.notice);
      await btn(p, /^저장$/).click();
      await sees(p, "모임 안내를 저장하고 2명에게 알렸어요");
      assert.equal(call("set_room_info").p_info.links[0].url, INFO.links[0].url);
      await p.getByText("알렸어요").waitFor({ state: "detached" });
      await fits(p, "확정-모임안내");
      await btn(p, "일정 관리").click();
      await btn(p, /날짜 · 시간 바꾸기/).click();
      assert.ok(await btn(p, "지금 확정된 일정이에요").isDisabled());
      await fits(p, "확정-날짜바꾸기");
      const next = day(4);
      if (next.slice(0, 7) !== day(3).slice(0, 7)) await btn(p, "다음 달").click();
      await p.getByRole("dialog").getByRole("gridcell", { name: new RegExp(`^${label(next)}`) }).first().click();
      await btn(p, /로 바꾸기/).click();
      await sees(p, "일정을 바꿨어요");
      assert.deepEqual([call("change_confirmed").p_date, call("change_confirmed").p_start], [next, 1320]);
      await c.close();
    }
  },
  async "관련 링크: 알아보고, 이름을 고치고, 순서를 바꾸고, 지움. 위험하거나 겹친 주소는 막음"() {
    reset(confirmed());
    const c = await open();
    const p = await go(c, `/rooms/${R(1)}`);
    await btn(p, /모임 안내 적기/).click();
    const add = async (url, name) => {
      await btn(p, "링크 추가").click();
      await p.getByLabel("링크 주소").fill(url);
      if (name) await p.getByLabel("보이는 이름").fill(name);
      await btn(p, /^추가$/).click();
    };
    await add("discord.gg/example");
    await sees(p, "디스코드 입장");
    await btn(p, "링크 추가").click();
    const url = p.getByLabel("링크 주소");
    for (const bad of ["디스코드", "javascript:alert(1)", "https://discord.com/api/webhooks/1/abc", "https://discord.gg/example"]) {
      await url.fill(bad);
      await btn(p, /^추가$/).click();
      assert.equal(await url.getAttribute("aria-invalid"), "true", bad);
    }
    await btn(p, /^취소$/).click();
    await add("https://open.kakao.com/o/example");
    await add("https://discord.gg.example.com/x");
    assert.equal(await p.getByText("디스코드 입장").count(), 1, "비슷한 주소는 디스코드로 보지 않음");
    await add("https://ccfolia.com/rooms/example");
    await add("https://example.com/sheet", "캐릭터 시트");
    assert.equal(await btn(p, "링크 추가").count(), 0, "다섯 개까지");
    await btn(p, "캐릭터 시트 더보기").click();
    await p.getByRole("menuitem", { name: "위로 옮기기" }).click();
    await btn(p, "오픈채팅 참여 더보기").click();
    await p.getByRole("menuitem", { name: "삭제" }).click();
    await btn(p, "코코포리아 입장 더보기").click();
    await p.getByRole("menuitem", { name: "수정" }).click();
    await p.getByLabel("보이는 이름").fill("세션 방");
    await btn(p, /^바꾸기$/).click();
    await fits(p, "모임안내-링크편집");
    await btn(p, /^저장$/).click();
    await sees(p, "모임 안내를 저장");
    assert.deepEqual(call("set_room_info").p_info.links.map((l) => [l.url, l.name]), [
      ["https://discord.gg/example", null], ["https://discord.gg.example.com/x", null], ["https://example.com/sheet", "캐릭터 시트"], ["https://ccfolia.com/rooms/example", "세션 방"],
    ]);
    await c.close();
  },
  async "모임 바로가기: 휴대폰은 3개 먼저, PC는 모두, 멤버는 고칠 수 없고 링크가 없으면 안 보임"() {
    const links = ["https://discord.gg/example", "https://open.kakao.com/o/example", "https://ccfolia.com/rooms/example", "https://example.com/very/long/secret-path"].map((url) => ({ url, name: null }));
    for (const wide of [false, true]) {
      reset({ ...confirmed(), room_info: [{ room_id: R(1), ...INFO, links }] });
      const c = await open(GA, wide);
      const p = await go(c, `/rooms/${R(1)}`);
      await sees(p, "모임 바로가기");
      const out = p.locator('a[target="_blank"]:visible');
      assert.equal(await out.count(), wide ? 4 : 3);
      await fits(p, "참여자-온라인");
      if (!wide) await btn(p, "1개 더 보기").click();
      assert.equal(await out.count(), 4);
      for (const a of await out.all()) assert.match(await a.getAttribute("rel"), /noopener noreferrer/);
      assert.ok(!(await p.locator("body").innerText()).includes("secret-path"), "긴 주소는 보이지 않음");
      assert.equal(await p.getByText("디스코드 입장").count(), 1, "안내 카드에 한 번 더 나오지 않음");
      assert.equal(await btn(p, /모임 안내 (적기|수정)|^수정$/).count(), 0);
      w.room_info = [];
      await p.reload();
      await sees(p, "확정된 일정");
      assert.equal(await p.getByText(/모임 바로가기|모임 안내/).count(), 0);
      await fits(p, "링크없는모임");
      await c.close();
    }
  },
  async "공지 공유: 상태에 맞는 글, 고치기, 복사와 공유, 외부 링크는 켤 때만"() {
    for (const wide of [false, true]) {
      reset({ ...confirmed({ changed_from: { date: day(2), start: 1140 } }), room_info: [{ room_id: R(1), ...INFO }] });
      const c = await open(HOST, wide);
      await c.grantPermissions(["clipboard-read", "clipboard-write"]);
      await c.addInitScript((wide) => {
        window.shared = [];
        Object.defineProperty(navigator, "share", { configurable: true, value: wide ? undefined : async (d) => void window.shared.push(d) });
      }, wide);
      const p = await go(c, `/rooms/${R(1)}`);
      await btn(p, "모임 공유").click();
      await sees(p, "초대 링크 복사");
      await fits(p, "모임공유");
      await btn(p, /^공지 공유/).click();
      const box = p.getByLabel("공지 내용");
      const text = () => box.inputValue();
      for (const x of ["일정이 바뀌었어요", `${label(day(2))}`, "오후 7시", "다음 날 오전 2시", INFO.notice, `/rooms/${R(1)}`]) assert.ok((await text()).includes(x), x);
      assert.ok(!/discord\.gg|code-0001/.test(await text()), "외부 링크와 초대 링크는 처음에 없음");
      await fits(p, "공지공유");
      await btn(p, /^확정$/).click();
      assert.ok(!(await text()).includes("기존 일정"));
      await p.getByText("외부 접속 링크 넣기").click();
      assert.ok((await text()).includes("https://discord.gg/example"));
      await box.fill("직접 고친 글");
      await btn(p, /^리마인드$/).click();
      await btn(p, "그대로 두기").click();
      assert.equal(await text(), "직접 고친 글");
      await btn(p, "공지 복사").click();
      await sees(p, "공지를 복사했어요");
      assert.equal(await p.evaluate(() => navigator.clipboard.readText()), "직접 고친 글");
      if (wide) assert.equal(await btn(p, "공유하기").count(), 0, "못 쓰는 기기에는 복사만");
      else {
        await btn(p, "공유하기").click();
        await sees(p, "공지를 공유했어요");
        assert.deepEqual(await p.evaluate(() => window.shared), [{ text: "직접 고친 글" }]);
      }
      assert.ok(!w.calls.some(([n]) => /set_room|update_room|change_confirmed/.test(n)), "모임 정보는 그대로");
      await c.close();
    }
  },
  async "공지에 적힌 외부 주소는 복사 · 공유 전에 한 번 알리고, 고치거나 그대로 보낼 수 있음"() {
    reset({ ...confirmed(), room_info: [{ room_id: R(1), ...INFO, notice: "지도는 https://example.com/map 를 봐 주세요" }] });
    const c = await open();
    await c.grantPermissions(["clipboard-read", "clipboard-write"]);
    await c.addInitScript(() => {
      window.shared = [];
      Object.defineProperty(navigator, "share", { configurable: true, value: async (d) => void window.shared.push(d.text) });
    });
    const p = await go(c, `/rooms/${R(1)}`);
    await btn(p, "모임 공유").click();
    await btn(p, /^공지 공유/).click();
    const box = p.getByLabel("공지 내용"), ask = p.getByText("작성한 공지에 외부 링크가 포함되어 있어요");
    await btn(p, "공지 복사").click();
    await ask.waitFor();
    assert.match(await p.getByRole("dialog", { name: /외부 링크/ }).innerText(), /https:\/\/example\.com\/map/);
    await fits(p, "공지공유-외부링크안내");
    await btn(p, "고치기").click();
    await p.waitForFunction(() => { const t = document.querySelector("textarea"); return document.activeElement === t && t.value.slice(t.selectionStart, t.selectionEnd) === "https://example.com/map"; });
    assert.equal(await p.getByText("공지를 복사했어요").count(), 0, "고치기를 누르면 아직 보내지 않음");
    await btn(p, "공유하기").click();
    await btn(p, "그대로 공유").click();
    await sees(p, "공지를 공유했어요");
    assert.ok((await p.evaluate(() => window.shared))[0].includes("https://example.com/map"), "주소를 지우지 않음");
    await btn(p, "공지 복사").click();
    await sees(p, "공지를 복사했어요");
    assert.equal(await ask.count(), 0, "같은 주소는 다시 묻지 않음");
    await box.fill(`${await box.inputValue()} discord.gg/other`);
    await btn(p, "공지 복사").click();
    await ask.waitFor();
    await btn(p, "고치기").click();
    await box.fill(`모임 확인하기 ${base}/rooms/${R(1)}`);
    await btn(p, "공유하기").click();
    await p.waitForFunction(() => window.shared.length === 2);
    assert.equal(await ask.count(), 0, "우리 모임 링크는 알리지 않음");
    await box.fill("https://example.com/new");
    await p.getByText("외부 접속 링크 넣기").click();
    await btn(p, "새로 쓰기").click();
    await btn(p, "공지 복사").click();
    await p.waitForFunction(async () => (await navigator.clipboard.readText()).includes("discord.gg/example"));
    assert.equal(await ask.count(), 0, "외부 링크를 켰으면 묻지 않음");
    await c.close();
  },
  async "모집 공지는 초대 링크를, 조율 공지는 미응답자 이름 없이"() {
    const t = talking();
    t.rooms[0].capacity = 5;
    t.rooms[0].room_members[2].submitted_at = null;
    reset(t);
    const c = await open();
    const p = await go(c, `/rooms/${R(1)}`);
    await btn(p, "모임 공유").click();
    await btn(p, /^공지 공유/).click();
    const box = p.getByLabel("공지 내용");
    const kinds = p.getByRole("group", { name: "공지 종류" }).getByRole("button");
    const all = {};
    for (const k of await kinds.all()) {
      await k.click();
      all[await k.innerText()] = await box.inputValue();
    }
    const said = Object.values(all);
    assert.ok(said.length >= 2 && said.some((x) => x.includes("/invite/code-0001")) && said.some((x) => x.includes(`/rooms/${R(1)}`)), JSON.stringify(all));
    assert.ok(said.every((x) => !x.includes("나루")));
    await c.close();
  },
  async "지난 재조율 요청은 답할 수 없고, 화면을 열어 둔 채 지나도 사라짐"() {
    const ask = (id, d, start) => ({ id, room_id: R(1), user_id: NA, guest_id: null, date: d, start_min: start, playtime_min: 240, status: "pending", created_at: "2026-01-01T00:00:00Z" });
    reset({ ...talking(), recheck_requests: [ask("old", day(0), 0), ask("now", day(2), 1140)] });
    w.notifications = [{ id: 1, user_id: NA, type: "recheck_request", room_id: R(1), actor_id: HOST, data: { room_name: "금요일 크툴루", actor_name: "이음", date: day(0), start: 0, playtime: 240 }, read_at: null, result: null, created_at: new Date().toISOString() }];
    const c = await open(NA);
    const p = await c.newPage();
    p.setDefaultTimeout(8000);
    await p.clock.install({ time: new Date() });
    await p.goto(`${base}/rooms/${R(1)}`);
    await sees(p, "이때 되는지 다시 물었어요");
    assert.equal(await p.getByRole("button", { name: /^돼요$/ }).count(), 1, "지난 요청은 카드가 없음");
    await sees(p, "답할 시간이 지났어요");
    await p.clock.fastForward(Date.parse(`${day(2)}T19:01:00+09:00`) - Date.now());
    await p.clock.fastForward(61000);
    await p.getByText("이때 되는지 다시 물었어요").first().waitFor({ state: "detached" });
    assert.equal(call("answer_recheck"), undefined);
    const q = await go(c, "/notifications");
    await sees(q, "답할 시간이 지난 요청이에요");
    await c.close();
  },
  async "다른 캘린더로 내보내기: 자정을 넘기는 모임, 장소는 켤 때만"() {
    reset({ ...confirmed(), room_info: [{ room_id: R(1), ...INFO }] });
    const c = await open();
    const p = await go(c, `/rooms/${R(1)}`);
    await btn(p, /다른 캘린더에도 추가/).click();
    await fits(p, "내보내기");
    const href = () => p.getByRole("link", { name: /Google 캘린더/ }).getAttribute("href");
    const utc = (d, min) => new Date(Date.parse(`${d}T00:00:00+09:00`) + min * 60000).toISOString().replace(/[-:]|\.\d+/g, "");
    assert.equal(new URL(await href()).searchParams.get("dates"), `${utc(day(3), 1320)}/${utc(day(3), 1560)}`);
    assert.ok(!(await href()).includes("discord"));
    await p.getByText("장소 · 준비물도 넣기").click();
    assert.ok(decodeURIComponent(await href()).includes("음성") && !(await href()).includes("discord.gg"), "접속 링크는 따로 켬");
    await p.getByText("접속 링크도 넣기").click();
    assert.ok(decodeURIComponent(await href()).includes("discord.gg/example"));
    const [file] = await Promise.all([p.waitForEvent("download"), btn(p, /일정 파일\(\.ics\) 저장/).click()]);
    const ics = await readFile(await file.path(), "utf8");
    assert.ok(ics.includes(`DTSTART:${utc(day(3), 1320)}`) && ics.includes("BEGIN:VCALENDAR\r\n") && ics.includes("디스코드"));
    await c.close();
  },
  async "확정된 뒤에 들어온 회원은 자기 캘린더에 넣을 수 있음"() {
    reset({ ...confirmed(), events: [] });
    const c = await open(GA);
    const p = await go(c, `/rooms/${R(1)}`);
    await btn(p, /내 캘린더에 넣기/).click();
    await sees(p, "내 캘린더에 넣었어요");
    assert.deepEqual(call("add_my_meeting"), { p_room: R(1) });
    assert.equal(await btn(p, /모임 안내 적기/).count(), 0, "안내는 방장만 적음");
    await c.close();
  },
  async "다음 모임 만들기: 멤버와 설정을 가져오고 회차로 묶고 그룹으로 저장"() {
    reset({ ...confirmed(), room_info: [{ room_id: R(1), ...INFO }], friendships: [friend(HOST, GA)] });
    const c = await open();
    const p = await go(c, `/rooms/${R(1)}`);
    await btn(p, /같은 멤버로 다음 모임 만들기/).click();
    await p.getByText("이 멤버를 그룹으로 저장하기").click();
    await p.getByText("연속 모임으로 묶기").click();
    await fits(p, "다음모임-시트");
    await btn(p, "2회차 만들기").click();
    await sees(p, "지난 모임의 설정을 가져왔어요");
    assert.deepEqual(call("insert:record_groups").people.map((x) => x.id), [GA, NA]);
    await fits(p, "다음모임-만들기");
    await btn(p, /^모임 만들기$/).click();
    await sees(p, "지난 모임에 같이 있던 사람");
    const made = call("create_room");
    assert.deepEqual([made.p_game, made.p_playtime, made.p_capacity, made.p_meet_mode], ["안개 속 저택", 240, 3, "online"]);
    assert.deepEqual(w.calls.filter(([n]) => n === "set_room_series").map(([, b]) => b), [{ p_room: R(1) }, { p_room: R(9), p_from: R(1) }]);
    const info = w.calls.filter(([n]) => n === "set_room_info").at(-1)[1].p_info;
    assert.ok(info.place && !info.links?.length && !info.notice, "링크와 공지는 가져오지 않음");
    await fits(p, "다음모임-초대");
    await btn(p, "2명 부르기").click();
    await sees(p, "1명을 불렀어요. 1명에게 초대 알림을 보냈어요");
    assert.deepEqual([call("invite_friends").p_users, call("invite_past_members").p_users], [[GA], [NA]]);
    await c.close();
  },
  async "모임 복제는 멤버 없이 설정만, 회차 목록에서 다른 회차로 감"() {
    const S = "s1";
    const eps = [1, 2, 3, 4].map((n) => room(n, { series_id: S, episode: n, ...(n < 3 ? { confirmed_date: day(-21 + 7 * n), confirmed_start: 1200, ended_at: "2026-01-01T00:00:00Z" } : n === 3 ? { confirmed_date: day(1), confirmed_start: 1200 } : {}) }));
    reset({ rooms: eps });
    for (const wide of [false, true]) {
      const c = await open(HOST, wide);
      const p = await go(c, `/rooms/${R(3)}`);
      const list = p.getByRole("region", { name: "회차" });
      await list.waitFor();
      const t = (await list.innerText()).replace(/\s+/g, " ");
      for (const x of [/1회차.*완료/, /3회차.*확정/, /4회차.*조율 중/, /다음 회차 만들기/]) assert.match(t, x);
      await list.scrollIntoViewIfNeeded();
      await fits(p, "회차");
      await btn(p, /모임 복제/).click();
      await sees(p, "지난 모임의 설정을 가져왔어요");
      assert.equal(await p.getByText(/명은 만든 뒤 초대 창에서/).count(), 0);
      await c.close();
    }
  },
  async "친구 탭 내 그룹: 함께한 모임 수와 바로 모임 만들기"() {
    const past = [1, 2, 3].map((n) => room(n, { confirmed_date: day(-n * 7), confirmed_start: 1200, ended_at: "2026-01-01T00:00:00Z" }, n === 3 ? [HOST, GA, NA] : [HOST, GA, NA, DA]));
    reset({ rooms: past, friendships: [friend(HOST, GA)], record_groups: [{ id: "g1", name: "금요일 TRPG", people: [GA, NA].map((id) => ({ id, name: NICK[id], role: null })) }] });
    for (const wide of [false, true]) {
      const c = await open(HOST, wide);
      const p = await go(c, "/friends");
      await p.getByRole("radio", { name: "내 그룹" }).click();
      await sees(p, "나 포함 3명 · 함께한 모임 3회");
      await sees(p, "2회 함께했어요 · 그룹으로 저장하기");
      await fits(p, "내그룹");
      await btn(p, /^모임 만들기$/).click();
      await sees(p, "2명은 만든 뒤 초대 창에서 확인하고 불러요");
      await c.close();
    }
  },
  async "플레이 통계와 월간 · 연간 결산 카드"() {
    const people = [GA, NA, DA].map((id) => ({ id, name: NICK[id], role: id === NA ? "gm" : null }));
    const y = day(0).slice(0, 4);
    const play = (n, o) => ({ id: `p${n}`, work_id: n % 3 ? "w1" : "w2", role: n % 4 ? "player" : "gm", character: null, people: people.slice(0, 1 + (n % 3)), memo: "비밀 메모", review: null, source_type: "meeting", source_key: null, source_event_id: null, source_room_id: n % 2 ? R(1) : R(2), source_gone: false, src_category: "c1", src_title: null, date: `${n > 9 ? y : y - 1}-01-0${1 + (n % 9)}`, date_precision: "day", start_min: 1200, end_min: 1440, time_edited: false, status: "confirmed", seq_override: null, created_at: "2026-01-01T00:00:00Z", ...o });
    const work = (id, title) => ({ id, collection_id: "k1", title, title_edited: false, source_series: null, source_room: null, dup_hint: false, created_at: "2026-01-01T00:00:00Z", rating: 4, players: 4, one_liner: null, cover_path: null, review: null, spoiler_memo: null });
    // 1월 1~9일이 아직 안 온 날이면 지난해 것으로 봄
    const late = day(0).slice(5) >= "01-10";
    reset({
      rooms: [room(1, { ended_at: "x" }), room(2, { ended_at: "x", meet_mode: "offline" })], friendships: [friend(HOST, GA)], categories: [{ id: "c1", name: "TRPG", color: "blue", position: 0 }],
      record_collections: [{ id: "k1", name: "TRPG", icon: "dice", color: "blue", position: 0, link_default: false, default_collect_from: null }],
      record_works: [work("w1", "안개 속 저택"), work("w2", "별빛 정거장")],
      record_plays: Array.from({ length: 18 }, (_, i) => play(i + 1, late ? {} : { date: `${y - 1}-0${1 + (i % 9)}-0${1 + (i % 9)}` })).concat(play(19, { source_type: "manual", source_room_id: null, src_category: null })),
    });
    for (const wide of [false, true]) {
      const c = await open(HOST, wide);
      const p = await go(c, "/records");
      await btn(p, /^통계$/).click();
      await sees(p, "많이 함께한 사람 TOP 5");
      const t = await p.locator("body").innerText();
      for (const x of ["GM 참여", "평균 시간", "온라인", "오프라인", "새로 함께한 사람", "요일"]) assert.ok(t.includes(x), x);
      assert.match(t, /미입력 1회는 비율에서 뺐어요/);
      assert.ok(!t.includes("비밀 메모"));
      await fits(p, "통계");
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/통계-전체-${wide ? "PC" : "휴대폰"}.png`, fullPage: true });
      await btn(p, "월간 · 연간 결산 카드").click();
      await p.getByRole("radio", { name: "월간" }).click();
      const card = p.getByRole("img", { name: /결산 미리보기/ });
      assert.match(await card.getAttribute("aria-label"), /년 \d+월 결산/);
      await p.getByRole("radio", { name: "연간" }).click();
      const said = await card.getAttribute("aria-label");
      assert.ok(!said.includes("안개 속 저택") && !said.includes("TRPG"), "작품 · 카테고리 이름은 켜야만 들어감");
      await fits(p, "결산");
      await p.getByRole("radio", { name: "스토리 9:16" }).click();
      await p.waitForTimeout(300);
      const [file] = await Promise.all([p.waitForEvent("download"), btn(p, "이미지 저장").click()]);
      const png = await readFile(await file.path());
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1920]);
      if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/결산카드-스토리.png`);
      await p.getByRole("radio", { name: "피드 4:5" }).click();
      await p.waitForTimeout(300);
      if (process.env.SHOTS) await ((await Promise.all([p.waitForEvent("download"), btn(p, "이미지 저장").click()]))[0].saveAs(`${process.env.SHOTS}/결산카드-피드.png`));
      await c.close();
    }
  },
  async "게스트도 초대 링크에서 답하고 모임 안내를 봄"() {
    const q = R(8);
    reset({ room_info: [INFO], recheck_requests: [{ id: q, date: day(3), start_min: 1140, playtime_min: 240, status: "pending" }] });
    const c = await open(null);
    const p = await go(c, "/invite/code-0001");
    await btn(p, /게스트/).click();
    await p.getByLabel("닉네임").fill("손님");
    await btn(p, /^참여하기$/).click();
    await sees(p, "이음님이 이때 되는지 다시 물었어요");
    await sees(p, INFO.notice);
    await fits(p, "재조율-게스트");
    await btn(p, "돼요").click();
    await sees(p, "에 된다고 답했어요");
    const sent = call("guest_recheck");
    assert.deepEqual([sent.p_id, sent.p_answer, !!sent.p_secret], [q, "yes", true]);
    await p.getByText("이때 되는지 다시 물었어요").waitFor({ state: "detached" });
    await c.close();
  },
  async "홈 확정 안내: 모두 응답한 방을 방장에게만 보이고, [나중에]와 확정 뒤에는 숨김"() {
    for (const wide of [false, true]) {
      const long = "아주 긴 이름의 금요일 저녁 크툴루의 부름 캠페인 모임방";
      const wait = room(4, { name: "응답 기다리는 방" });
      wait.room_members[1].submitted_at = null;
      reset({ rooms: [room(1, { name: long }), room(2), room(3), wait, room(5, { name: "자리 남은 방", capacity: 9 })] });
      const card = (p) => p.getByRole("region", { name: "확정을 기다리는 모임" });
      const g = await open(NA, wide);
      const q = await go(g, "/");
      await btn(q, "일정 추가").waitFor();
      await q.waitForTimeout(500);
      assert.equal(await card(q).count(), 0, "방장이 아니면 안 보임");
      await g.close();
      const c = await open(HOST, wide);
      const p = await go(c, "/");
      await card(p).getByText("3명 모두 응답 · 추천 일정 보기").first().waitFor();
      assert.equal(await card(p).getByRole("listitem").count(), 2);
      await card(p).getByRole("link", { name: "모임방 1개 더 보기" }).waitFor();
      for (const t of ["응답 기다리는 방", "자리 남은 방"]) assert.equal(await card(p).getByText(t).count(), 0, t);
      await fits(p, "확정안내-홈");
      await card(p).getByRole("link", { name: new RegExp(long) }).click();
      await p.waitForURL(`**/rooms/${R(1)}`);
      // 확정하면 빠짐
      Object.assign(w.rooms[0], { confirmed_date: day(3), confirmed_start: 1140 });
      await p.goto(base + "/");
      await card(p).waitFor();
      assert.equal(await card(p).getByText(long).count(), 0);
      // [나중에]는 다시 열어도 숨고, 새로 다 모인 방은 바로 보임
      await card(p).getByRole("button", { name: "나중에" }).click();
      await card(p).waitFor({ state: "detached" });
      await p.reload();
      await btn(p, "일정 추가").waitFor();
      await p.waitForTimeout(500);
      assert.equal(await card(p).count(), 0);
      wait.room_members[1].submitted_at = "2026-01-02T00:00:00Z";
      await p.reload();
      await card(p).getByText("응답 기다리는 방").waitFor();
      await c.close();
    }
  },
  async "처음 안내: 홈은 회원에게, 모임방은 방장과 참여자에게 저마다 한 번만"() {
    for (const wide of [false, true]) {
      const NEW = { notify: { offline_routine: false } };
      reset({ ...talking(), ...NEW });
      const c = await open(NA, wide);
      const p = await go(c, "/");
      const card = p.getByRole("dialog", { name: /안내 \d\/\d/ });
      const walk = async (name, titles, end, shot) => {
        for (const [i, t] of titles.entries()) {
          await p.getByRole("dialog", { name: `${name} ${i + 1}/${titles.length}. ${t}` }).waitFor();
          await fits(p, `${shot}-${i + 1}`);
          assert.ok(await p.evaluate(() => {
            const r = document.querySelector('[role="dialog"]').getBoundingClientRect();
            const ring = document.querySelector('[class*="200vmax"]')?.getBoundingClientRect();
            return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && !!ring && (ring.bottom <= r.top || ring.top >= r.bottom);
          }), `${t}: 설명과 밝은 곳이 겹치거나 화면 밖`);
          await card.getByRole("button", { name: i === titles.length - 1 ? end : "다음" }).click();
        }
        await card.waitFor({ state: "detached" });
      };
      await walk("처음 안내", ["캘린더에서 한눈에 봐요", "내 일정을 적어 두세요", "모임할 수 있는 날을 정해요", "친구와 날짜를 맞춰요"], "시작하기", "안내-홈");
      assert.equal(w.notify.home_guide, false);
      await p.goto(`${base}/rooms/${R(1)}`);
      await walk("모임방 안내", ["내 응답은 여기서 고쳐요", "함께 되는 날이 여기에 나와요", "확정은 방장이 해요"], "시작하기", "안내-참여자");
      assert.deepEqual(w.notify, { offline_routine: false, home_guide: false, member_guide: false }, "다른 설정은 그대로");
      for (const [path, seen] of [["/", "일정 추가"], [`/rooms/${R(1)}`, "내 응답 수정"]]) {
        await p.goto(base + path);
        await btn(p, seen).waitFor();
        await p.waitForTimeout(300);
        assert.equal(await card.count(), 0, `${path} 다시 안 나옴`);
      }
      await c.close();
      // 방장은 방장 안내, [건너뛰기]도 다시 안 나옴
      Object.assign(w, { notify: { offline_routine: false, home_guide: false } });
      const h = await open(HOST, wide);
      const q = await go(h, `/rooms/${R(1)}`);
      await q.getByRole("dialog", { name: "방장 안내 1/3. 온라인과 오프라인을 나눠요" }).waitFor();
      await btn(q, "건너뛰기").click();
      await q.getByRole("dialog").waitFor({ state: "detached" });
      assert.equal(w.notify.host_guide, false);
      await h.close();
    }
  },
  async "처음 안내: 게스트는 코드를 받은 뒤 한 번 보고 되는 날을 고름"() {
    for (const wide of [false, true]) {
      reset({ ...talking(), guestDone: false, recovery: "aaaa-bbbb-cccc" });
      const c = await open(null, wide);
      const p = await go(c, "/invite/code-0001");
      await btn(p, /게스트/).click();
      await p.getByLabel("닉네임").fill("손님");
      await btn(p, /^참여하기$/).click();
      await sees(p, "이 코드를 보관해 주세요");
      w.recovery = null;
      await btn(p, "모임방으로 가기").click();
      for (const [i, t] of ["되는 날을 알려 주세요", "함께 되는 날이 여기에 나와요", "확정은 방장이 해요"].entries()) {
        await p.getByRole("dialog", { name: `모임방 안내 ${i + 1}/3. ${t}` }).waitFor();
        await fits(p, `안내-게스트-${i + 1}`);
        await p.getByRole("dialog").getByRole("button", { name: i === 2 ? "되는 날 고르기" : "다음" }).click();
      }
      await sees(p, "내 응답 수정");
      w.back = true;
      await p.goto(`${base}/invite/code-0001`);
      await btn(p, /이어서|게스트/).click().catch(() => {});
      await sees(p, "되는 날을 골라 주세요");
      await p.waitForTimeout(300);
      assert.equal(await p.getByRole("dialog", { name: /모임방 안내/ }).count(), 0, "같은 기기에서 다시 안 나옴");
      await c.close();
    }
  },
  async "알림: 재조율 요청과 다음 모임 초대에서 바로 갈 수 있음"() {
    const n = (id, type, data) => ({ id, user_id: NA, type, room_id: R(1), actor_id: HOST, data: { room_name: "금요일 크툴루", actor_name: "이음", ...data }, read_at: null, result: null, created_at: new Date().toISOString() });
    reset({ ...talking(), notifications: [n(1, "recheck_request", { date: day(3), start: 1140 }), n(2, "next_room", { code: "code-0009" }), n(3, "confirmed", { date: day(3), start: 1140, end: 1380, changed: true }), n(4, "room_info", {})] });
    const c = await open(NA);
    const p = await go(c, "/notifications");
    await sees(p, "되는지 다시 물었어요");
    await sees(p, "모임 일정이 바뀌었어요");
    await sees(p, "모임 안내가 바뀌었어요");
    await fits(p, "알림");
    await btn(p, "초대 보기").click();
    await p.waitForURL(/\/invite\/code-0009/);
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
    const t = Date.now();
    try {
      await run();
      console.log(`ok   ${name} (${Date.now() - t}ms)`);
    } catch (e) {
      bad++;
      console.log(`실패 ${name}\n     ${String(e.message).split("\n").slice(0, 9).join("\n     ")}`);
      if (process.env.DUMP) for (const p of browser.contexts().flatMap((c) => c.pages())) console.log("     화면", p.url(), JSON.stringify((await p.locator("body").innerText()).slice(0, 900)), JSON.stringify(w.calls.slice(-6)));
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
