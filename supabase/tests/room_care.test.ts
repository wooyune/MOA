// 0048: 재조율 요청 · 모임 안내 · 확정 뒤 바꾸기 · 다음 모임 · 회차 · 내 그룹. 운영 DB처럼 0042까지만 적용한 뒤 얹어 봄. 실행은 supabase/tests/run-local.sh
import assert from "node:assert/strict";
import { test } from "node:test";
import { computeRoom, type RoomRow } from "../../lib/room";
import { bad, day, file, psql, q } from "./helpers";
const U = (n: number) => `b0480000-0000-0000-0000-00000000000${n}`;
const [A, B, C, D, E] = [1, 2, 3, 4, 5].map(U);
for (const f of ["0037_avail_days", "0038_period_events", "0039_room_response", "0041_routine_active", "0042_confirm_short"]) file(`migrations/${f}.sql`);
const cnt = (sql: string) => Number(psql(`select count(*) from ${sql}`));
psql(`insert into auth.users (id,email,aud,role) select ('b0480000-0000-0000-0000-00000000000'||n)::uuid, 'u'||n||'@x.test','authenticated','authenticated' from generate_series(1,6) n`);
const mk = (cap: number, useTime = true, host = A) => q(host, `select create_room('작품','작품',240,'${day(0)}'::date,'${day(13)}'::date,null,${cap},null,null,${useTime},'online')`);
const code = (room: string) => psql(`select invite_code from rooms where id='${room}'`);
const join = (room: string, ...us: string[]) => us.forEach((u) => q(u, `select join_by_code('${code(room)}')`));
const save = (room: string, u: string, items: object[]) => q(u, `select save_room_response('${room}','${JSON.stringify(items)}'::jsonb,${psql(`select response_rev from room_members where room_id='${room}' and user_id='${u}'`)})`);
const allDays = Array.from({ length: 14 }, (_, i) => day(i));
const open = (room: string, ...us: string[]) => us.forEach((u) => save(room, u, [{ days: allDays, kind: "all" }]));
const ask = (room: string, d: number, s: number, ...us: string[]) => q(A, `select send_recheck('${room}','${day(d)}',${s},'{${us}}')`);
const asked = (room: string, u: string, d: number) => psql(`select id from recheck_requests where room_id='${room}' and coalesce(user_id,guest_id)='${u}' and date='${day(d)}'`);
const rows = (room: string) => JSON.parse(psql(`select json_build_object('room', to_json(r), 'members', (select json_agg(m) from room_members m where room_id = r.id), 'avail', (select coalesce(json_agg(a order by id),'[]') from availability a where room_id = r.id), 'raw', (select json_agg(_busy_of(r.id, m.user_id)) from room_members m where room_id = r.id and submitted_at is not null)) from rooms r where id = '${room}'`));
/** 화면 계산과 서버 판정이 같은지 함께 봄 */
const can = (room: string, u: string, d: number, s: number, len: number) => {
  const o = rows(room), dateOnly = len === 1440;
  const c = computeRoom({ ...o.room, use_time: !dateOnly, playtime_min: dateOnly ? o.room.playtime_min : len, pref_start: null, pref_end: null } as RoomRow, o.members, o.avail, o.raw);
  const screen = c.startsOn(day(d)).some((x) => (dateOnly || x.start === s) && x.ok.includes(u));
  assert.equal(psql(`select _can_at(r,'${u}','${day(d)}',${s},${len}) from rooms r where id='${room}'`) === "t", screen, `화면과 서버가 다름 ${d}일 ${s}분 ${len}분`);
  return screen;
};
const TABLES = ["availability", "response_days", "events", "day_offs", "avail_days", "room_members", "room_guests", "change_requests", "notifications", "record_groups", "user_settings"];
const sum = () => psql(`select md5(concat(${TABLES.map((x) => `(select string_agg(to_jsonb(a)::text,'|' order by to_jsonb(a)::text) from ${x} a)`)},(select string_agg((to_jsonb(r)-'series_id'-'episode')::text,'|' order by id) from rooms r)))`);

test("0048을 적용해도 예전 값이 그대로", () => {
  const r = mk(2); join(r, B); open(r, A, B); q(A, `select confirm_room('${r}','${day(3)}',1140)`); const o = mk(3); join(o, C); open(o, C);
  const s = sum(); file("migrations/0048_room_care.sql"); assert.equal(sum(), s);
  psql(`delete from rooms; delete from events; delete from notifications`);
});

test("재조율: 방장만 보내고, 이미 응답했고 안 되는 사람에게만, 응답은 그대로", () => {
  const r = mk(4); join(r, B, C, D);
  q(B, `insert into events (user_id,kind,title,date,start_min,end_min) values ('${B}','personal','비밀약속','${day(6)}',1080,1440)`);
  open(r, A, B); save(r, C, [{ days: [day(5)], kind: "all" }]);
  assert.ok(!can(r, B, 6, 1140, 240) && !can(r, C, 6, 1140, 240));
  const before = psql(`select md5(json_agg(a order by id)::text) from availability a`);
  bad(B, `select send_recheck('${r}','${day(6)}',1140,'{${C}}')`, /방장만/);
  bad(A, `select send_recheck('${r}','${day(20)}',1140,'{${C}}')`, /날짜를 확인/);
  bad(A, `select send_recheck('${r}','${day(6)}',1145,'{${C}}')`, /날짜를 확인/);
  assert.equal(ask(r, 6, 1140, A, B, C, D), "2"); assert.equal(ask(r, 6, 1140, B, C), "0"); assert.equal(ask(r, 7, 1140, C), "0", "답을 기다리는 요청이 있으면 또 안 보냄");
  assert.equal(psql(`select md5(json_agg(a order by id)::text) from availability a`), before);
  assert.deepEqual([A, B, D].map((u) => q(u, `select count(*) from recheck_requests`)), ["2", "1", "0"]);
  bad(B, `update recheck_requests set status='yes'`, /permission denied/); bad(B, `insert into recheck_requests(room_id,user_id,date,start_min,playtime_min) values('${r}','${B}','${day(6)}',0,240)`, /permission denied/);
  for (const u of [A, C]) bad(u, `select answer_recheck('${asked(r, B, 6)}','yes')`, /이미 끝난/);
  bad(B, `select answer_recheck('${asked(r, B, 6)}','maybe')`, /bad request/);
  q(B, `select answer_recheck('${asked(r, B, 6)}','yes')`);
  assert.ok(can(r, B, 6, 1140, 240)); assert.ok(!can(r, B, 6, 1080, 60), "약속의 나머지 시간은 그대로 안 됨"); assert.ok(!can(r, B, 6, 1380, 60));
  assert.ok(can(r, B, 6, 600, 240) && can(r, B, 7, 600, 240));
  assert.equal(cnt(`events where user_id='${B}' and title='비밀약속'`), 1);
  assert.ok(!psql(`select string_agg(data::text,'') from notifications where room_id='${r}'`).includes("비밀"));
  bad(B, `select answer_recheck('${asked(r, B, 6)}','no')`, /이미 끝난/);
  // 불가능이던 사람은 요청받은 시간만 열림. D가 응답 전이라 아직 준비 안 됨
  q(C, `select answer_recheck('${asked(r, C, 6)}','yes')`); assert.ok(can(r, C, 6, 1140, 240) && !can(r, C, 6, 600, 240) && can(r, C, 5, 600, 240));
  assert.equal(psql(`select string_agg(data->>'answer'||(data->>'ready'),',' order by id) from notifications where user_id='${A}' and type='recheck_answer'`), "yesfalse,yesfalse");
  // 모두 되면 ready. 자동으로 확정되지는 않음
  save(r, D, [{ days: [day(8)], kind: "all" }]); ask(r, 6, 1140, D); q(D, `select answer_recheck('${asked(r, D, 6)}','yes')`);
  assert.equal(psql(`select data->>'ready' from notifications where user_id='${A}' and type='recheck_answer' order by id desc limit 1`), "true");
  assert.equal(psql(`select confirmed_date is null from rooms where id='${r}'`), "t");
  // 어렵다고 하면 그대로, 같은 시간은 다시 못 물음. 하루 세 번까지
  ask(r, 9, 1140, C); q(C, `select answer_recheck('${asked(r, C, 9)}','no')`); assert.ok(!can(r, C, 9, 1140, 240)); assert.equal(ask(r, 9, 1140, C), "0");
  assert.equal(ask(r, 10, 1140, C), "1"); q(A, `select cancel_recheck('${asked(r, C, 10)}')`); bad(C, `select answer_recheck('${asked(r, C, 10)}','yes')`, /이미 끝난/);
  assert.equal(ask(r, 11, 1140, C), "0", "오늘 세 번 물음");
  // 확정하면 남은 요청이 닫힘
  assert.equal(ask(r, 11, 1140, D), "1"); q(A, `select confirm_room('${r}','${day(6)}',1140)`);
  assert.equal(psql(`select status from recheck_requests where id='${asked(r, D, 11)}'`), "closed");
  assert.equal(cnt(`notifications where type='recheck_request' and result is null and room_id='${r}'`), 0);
});

test("재조율: 반복·자정 넘김·기간 일정과 겹쳐도 요청받은 시간만 열림", () => {
  const r = mk(2); join(r, C); open(r, A);
  const dow = new Date(day(4) + "T00:00:00Z").getUTCDay();
  q(C, `insert into events (user_id,kind,title,date,start_min,end_min,repeat_days,exceptions) values ('${C}','personal','운동','${day(4)}',1140,1560,'{${dow}}','{}')`);
  q(C, `insert into events (user_id,kind,title,date,start_min,end_min,period_end_min) values ('${C}','personal','여행','${day(6)}',840,1440,${3 * 1440 + 1080})`);
  open(r, C); assert.ok(!can(r, C, 4, 1200, 240) && !can(r, C, 7, 1140, 240) && !can(r, C, 7, 600, 240));
  ask(r, 4, 1200, C); q(C, `select answer_recheck('${asked(r, C, 4)}','yes')`);
  assert.ok(can(r, C, 4, 1200, 240) && !can(r, C, 4, 1140, 60)); assert.ok(!can(r, C, 5, 0, 120), "자정 뒤 남은 시간은 그대로 안 됨"); assert.ok(!can(r, C, 11, 1200, 240), "다음 주 반복은 그대로");
  ask(r, 7, 1140, C); q(C, `select answer_recheck('${asked(r, C, 7)}','yes')`);
  assert.ok(can(r, C, 7, 1140, 240) && !can(r, C, 7, 600, 240) && !can(r, C, 8, 1140, 240));
});

test("재조율: 확정된 다른 모임과 겹치면 안 열림, 날짜만 맞추는 방, 게스트", () => {
  const m = mk(2); join(m, D); open(m, A, D); q(A, `select confirm_room('${m}','${day(10)}',1140)`);
  const r = mk(2); join(r, D); open(r, A, D); ask(r, 10, 1200, D);
  bad(D, `select answer_recheck('${asked(r, D, 10)}','yes')`, /겹쳐요/); assert.equal(psql(`select status from recheck_requests where id='${asked(r, D, 10)}'`), "pending");
  const o = mk(3, false); join(o, D); open(o, A); save(o, D, [{ days: [day(4)], kind: "all" }]); q(A, `select manage_guests('${o}',true)`);
  const g = JSON.parse(psql(`select guest_access('${code(o)}','join',null,'손님',null)`)) as { session: string; me: string; asks: unknown[]; info: unknown };
  assert.deepEqual([g.asks, g.info], [[], null]);
  psql(`select guest_access('${code(o)}','save','${g.session}',null,'[{"date":"${day(4)}","start_min":1200,"end_min":1440}]')`);
  assert.equal(ask(o, 5, 0, D, g.me), "2");
  const see = JSON.parse(psql(`select guest_access('${code(o)}','read','${g.session}',null,null)`)); assert.equal(see.asks.length, 1); assert.equal(see.asks[0].date, day(5));
  assert.throws(() => psql(`select guest_recheck('${code(o)}','nope','${see.asks[0].id}','yes')`), /invalid/);
  assert.throws(() => psql(`select guest_recheck('${code(o)}','${g.session}','${asked(o, D, 5)}','yes')`), /이미 끝난/);
  bad(D, `select guest_recheck('${code(o)}','${g.session}','${see.asks[0].id}','yes')`, /permission denied/);
  psql(`select guest_recheck('${code(o)}','${g.session}','${see.asks[0].id}','yes')`); q(D, `select answer_recheck('${asked(o, D, 5)}','yes')`);
  assert.ok(can(o, D, 5, 0, 1440)); assert.equal(psql(`select string_agg(s->>'date',',' order by s->>'date') from room_guests g, jsonb_array_elements(slots) s where g.id='${g.me}'`), `${day(4)},${day(5)}`);
  const last = JSON.parse(psql(`select json_agg(data order by id) from notifications where room_id='${o}' and type='recheck_answer'`)); assert.equal(last[0].actor_name, "손님"); assert.equal(last[1].ready, true);
});

test("모임 안내: 참여자만 보고 방장만 고침, 초대 미리보기에는 없음", () => {
  const r = mk(2); join(r, B); const set = (o: object, n = false) => `select set_room_info('${r}','${JSON.stringify(o)}'::jsonb,${n})`;
  bad(B, set({ place: "집" }), /방장만/); bad(A, set({ link: "javascript:alert(1)" }), /https/); bad(A, set({ notice: "가".repeat(501) }), /글자 수/);
  assert.equal(q(A, set({ place: " 홍대 ", link: "https://a.test/x", cost: "" }, true)), "0", "확정 전에는 알리지 않음");
  assert.equal(q(B, `select place||coalesce(cost,'-') from room_info where room_id='${r}'`), "홍대-"); assert.equal(q(D, `select count(*) from room_info`), "0");
  bad(A, `insert into room_info(room_id,place) values('${r}','x')`, /permission denied/);
  assert.ok(!psql(`select invite_preview('${code(r)}')`).includes("a.test"));
  open(r, A, B); q(A, `select confirm_room('${r}','${day(3)}',1140)`);
  assert.equal(q(A, set({ place: "강남" }, true)), "1"); assert.equal(q(A, set({ place: "강남역" }, true)), "0", "안 읽은 알림이 있으면 또 보내지 않음"); assert.equal(q(A, set({ place: "강남역" }, true)), "0");
  assert.ok(!psql(`select string_agg(data::text,'') from notifications where type='room_info'`).includes("강남")); q(A, set({})); assert.equal(cnt(`room_info where room_id='${r}'`), 0);
});

test("확정 뒤 바꾸기: 한 번에 바뀌고 응답·다른 일정은 그대로, 늦게 온 사람은 직접 넣음", () => {
  const r = mk(3); join(r, B); open(r, A, B); q(A, `select confirm_room('${r}','${day(3)}',1140)`);
  const keep = psql(`select md5(json_agg(a order by id)::text) from availability a where room_id='${r}'`);
  bad(B, `select change_confirmed('${r}','${day(4)}',600)`, /방장만/); bad(A, `select change_confirmed('${r}','${day(-1)}',600)`, /날짜를 확인/); bad(A, `select change_confirmed('${r}','${day(0)}',0)`, /이미 지난/);
  q(A, `select change_confirmed('${r}','${day(4)}',1380)`);
  assert.equal(psql(`select string_agg(distinct date||' '||start_min||'-'||end_min, ',') from events where meeting_room_id='${r}'`), `${day(4)} 1380-1620`); assert.equal(cnt(`events where meeting_room_id='${r}'`), 2);
  assert.equal(cnt(`notifications where room_id='${r}' and user_id='${B}' and type='confirmed' and result is null and (data->>'changed')::boolean`), 1);
  assert.equal(psql(`select md5(json_agg(a order by id)::text) from availability a where room_id='${r}'`), keep);
  const n = cnt("notifications"); q(A, `select change_confirmed('${r}','${day(4)}',1380)`); assert.equal(cnt("notifications"), n, "같은 값이면 알리지 않음");
  q(A, `select change_confirmed('${r}','${day(20)}',null)`); assert.equal(psql(`select use_time from rooms where id='${r}'`), "f"); assert.equal(cnt(`events where meeting_room_id='${r}' and all_day and blocks_day and date='${day(20)}'`), 2);
  q(A, `select change_confirmed('${r}','${day(4)}',600)`);
  join(r, C); assert.equal(cnt(`events where meeting_room_id='${r}' and user_id='${C}'`), 0); q(C, `select add_my_meeting('${r}')`); q(C, `select add_my_meeting('${r}')`);
  assert.equal(psql(`select date||' '||start_min||'-'||end_min from events where meeting_room_id='${r}' and user_id='${C}'`), `${day(4)} 600-840`); bad(D, `select add_my_meeting('${r}')`, /확정된 모임이/);
});

test("다음 모임 알림: 같은 방에 있던 사람만, 차단·중복은 빼고, 바로 참여시키지 않음", () => {
  psql(`delete from rooms; delete from notifications`);
  const r = mk(4); join(r, B, C); q(C, `select block_user('${A}')`); const n = mk(4); const go = (u: string) => `select invite_past_members('${n}','{${A},${B},${B},${C},${E}}')`;
  bad(B, go(B), /방장만/); assert.equal(q(A, go(A)), "1"); assert.equal(q(A, go(A)), "0");
  assert.equal(psql(`select user_id||(data->>'code') from notifications where type='next_room'`), B + code(n)); assert.equal(cnt(`room_members where room_id='${n}'`), 1);
  psql(`delete from blocks`);
});

test("회차: 지정한 방에만, 방장만, 다음 번호로 이어지고 겹치지 않음", () => {
  const [a, b, c] = [mk(2), mk(2), mk(2)]; join(a, B);
  assert.equal(cnt("rooms where series_id is not null"), 0); bad(B, `select set_room_series('${a}')`, /방장만/); bad(A, `select set_room_series('${b}',1,'${a}')`, /방장만 다음/);
  psql(`update rooms set ended_at=now() where id='${a}'`); assert.equal(q(A, `select set_room_series('${a}',3)`), "3", "지난 모임도 지정됨");
  assert.equal(q(A, `select set_room_series('${b}',1,'${a}')`), "4"); assert.equal(q(A, `select set_room_series('${b}',1,'${a}')`), "4"); assert.equal(q(A, `select set_room_series('${c}',1,'${b}')`), "5");
  bad(A, `select set_room_series('${c}',4)`, /이미 있는/); assert.equal(q(A, `select set_room_series('${c}',7)`), "7"); bad(A, `select set_room_series('${c}',0)`, /999/);
  assert.equal(q(B, `select count(*) from rooms where series_id is not null`), "1", "들어가 있지 않은 회차는 안 보임"); q(B, `update rooms set episode=9`); assert.equal(cnt(`rooms where episode=9`), 0);
  q(A, `select set_room_series('${c}',null)`); assert.equal(psql(`select series_id is null and episode is null from rooms where id='${c}'`), "t");
});

test("내 그룹: 같은 방 회원도 넣을 수 있고, 모르는 사람은 못 넣고, 남은 못 봄", () => {
  const p = (...us: string[]) => JSON.stringify(us.map((id) => ({ id, name: "이름", role: null })));
  q(A, `insert into record_groups(name,people) values('금요일 TRPG','${p(B, "local:" + U(9))}')`); bad(A, `insert into record_groups(name,people) values('x','${p(E)}')`, /invalid friend/); bad(A, `insert into record_groups(name,people) values('x','${p(A)}')`, /invalid friend/);
  assert.equal(q(B, `select count(*) from record_groups`), "0"); psql(`delete from rooms`); q(A, `update record_groups set name='토요일', people='${p(B)}'`); assert.equal(q(A, `select name from record_groups`), "토요일");
});

test("되돌려도 응답·일정·그룹이 그대로", () => {
  const r = mk(2); join(r, B); open(r, A, B); const s = sum(); file("rollback/0048.sql"); assert.equal(sum(), s); q(A, `select confirm_room('${r}','${day(3)}',1140)`); assert.equal(cnt(`events where meeting_room_id='${r}'`), 2);
});
