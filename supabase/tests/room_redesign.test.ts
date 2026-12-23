// 0039: 내 응답 한 번에 저장, 다른 멤버 일정 가리기, 응답 요청, 확정. 실행은 supabase/tests/run-local.sh
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { computeRoom, type AvailRow, type BusyRow, type MemberRow, type RoomRow } from "../../lib/room";
import { as, bad, day, DB, file, psql, q } from "./helpers";
const conn = ["-h", process.env.PGHOST ?? "/tmp", "-p", process.env.PGPORT ?? "5499", "-U", "postgres", "-d", DB, "-AtqX", "-v", "ON_ERROR_STOP=1"];
const U = (n: number) => `b0390000-0000-0000-0000-00000000000${n}`;
const [A, B, C, D] = [1, 2, 3, 4].map(U);
file("migrations/0037_avail_days.sql"); file("migrations/0038_period_events.sql");
let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
const rows = (room: string) => JSON.parse(psql(`select json_build_object('room', to_json(r), 'members', (select json_agg(m) from room_members m where room_id = r.id), 'avail', (select coalesce(json_agg(a order by id),'[]') from availability a where room_id = r.id), 'raw', (select json_agg(_busy_of(r.id, m.user_id)) from room_members m where room_id = r.id and submitted_at is not null)) from rooms r where id = '${room}'`));
const calc = (o: { room: RoomRow; members: MemberRow[]; avail: AvailRow[] }, busy: BusyRow[], useTime: boolean) => {
  const c = computeRoom({ ...o.room, use_time: useTime } as RoomRow, o.members, o.avail, busy);
  return JSON.stringify([c.candidates, Array.from({ length: 14 }, (_, i) => c.startsOn(day(i)).map((s) => [s.start, [...s.ok].sort()]))]);
};
const cnt = (sql: string) => Number(psql(`select count(*) from ${sql}`));
psql(`insert into auth.users (id,email,aud,role) select ('b0390000-0000-0000-0000-00000000000'||n)::uuid, 'u'||n||'@x.test','authenticated','authenticated' from generate_series(1,6) n`);
const mk = (cap: number, useTime: boolean, mode = "online") => q(A, `select create_room('작품','작품',240,'${day(0)}'::date,'${day(13)}'::date,null,${cap},null,null,${useTime},'${mode}')`);
const join = (room: string, u: string) => { const code = psql(`select invite_code from rooms where id='${room}'`); q(u, `select join_by_code('${code}')`); };
const rev = (room: string, u: string) => psql(`select response_rev from room_members where room_id='${room}' and user_id='${u}'`);
const save = (room: string, u: string, items: object[], r = rev(room, u)) => JSON.parse(q(u, `select save_room_response('${room}','${JSON.stringify(items)}'::jsonb,${r})`));
const can = (room: string, u: string, d: string, s: number, len: number) => {
  const o = rows(room); const r = { ...o.room, use_time: true, playtime_min: len, pref_start: null, pref_end: null } as RoomRow;
  return computeRoom(r, o.members, o.avail, o.raw).startsOn(d).some((x) => x.start === s && x.ok.includes(u));
};
const allDays = Array.from({ length: 14 }, (_, i) => day(i));

const all39 = (rev = "") => psql(`select md5(concat(${["availability a", "response_days a", "events a", "day_offs a", "avail_days a", "rooms a", "room_guests a", "change_requests a", "notifications a"].map((x) => `(select string_agg(to_jsonb(a)::text, '|' order by to_jsonb(a)::text) from ${x})`)},(select string_agg((to_jsonb(m)${rev})::text, '|' order by room_id, user_id) from room_members m)))`);

test("0039를 적용해도 모든 값과 추천이 그대로", () => {
  const r = mk(3, true); for (const u of [B, C]) join(r, u);
  const slots = JSON.stringify([2, 3, 5, 8].map((d) => ({ date: day(d), start_min: 1080, end_min: 1440 })));
  for (const u of [A, B, C]) q(u, `select submit_room_times('${r}','${slots}'::jsonb)`);
  psql(`insert into events (user_id,kind,title,date,start_min,end_min) values ('${B}','personal','약속','${day(3)}',1140,1300)`);
  q(C, `select save_room_days('${r}',array['${day(5)}']::date[],'off',null,null,'[]')`);
  const o = rows(r), before = [true, false].map((x) => calc(o, o.raw, x)), h = all39();
  file("migrations/0039_room_response.sql");
  assert.equal(all39(" - 'response_rev'"), h);
  const n = rows(r); assert.deepEqual([true, false].map((x) => calc(n, JSON.parse(q(A, `select room_busy('${r}')`)), x)), before);
  // 예전 화면도 그대로: 시작 시간만 넘겨 확정
  assert.equal(psql(`select pronargdefaults from pg_proc where proname='confirm_room'`), "2");
  q(A, `select delete_room('${r}')`); psql(`delete from events; delete from notifications`);
});

test("가린 일정으로 계산해도 추천·날짜별 결과가 같고 원본은 안 보임 (무작위 60방)", () => {
  let hidden = 0;
  for (let k = 0; k < 60; k++) {
    const id = `b0390000-0000-0000-0001-${String(k).padStart(12, "0")}`; let s = "";
    s += `delete from events where user_id::text like 'b0390000%'; delete from day_offs where user_id::text like 'b0390000%';`;
    s += `insert into rooms (id,name,game,host_id,playtime_min,range_start,range_end,capacity,invite_code,use_time) values ('${id}','r','r','${A}',${[120, 240, 600][k % 3]},'${day(0)}','${day(13)}',4,'mask${k}',true);`;
    for (const u of [A, B, C, D]) {
      s += `insert into room_members (room_id,user_id,submitted_at) values ('${id}','${u}',now()) on conflict (room_id,user_id) do update set submitted_at=now();`;
      for (let d = 0; d < 14; d++) if (rnd(5)) { const a = rnd(40) * 30; s += `insert into availability (room_id,user_id,date,start_min,end_min) values ('${id}','${u}','${day(d)}',${rnd(3) ? a : 0},${rnd(3) ? Math.min(2880, a + 240 + rnd(30) * 30) : 1440 + a / 2 - (a / 2) % 30});`; if (!rnd(8)) s += `insert into availability (room_id,user_id,date,start_min,end_min,kind) values ('${id}','${u}','${day(d)}',0,1440,'start');`; }
      for (let e = 0; e < 7; e++) { const a = rnd(47) * 30, z = a + 30 * (1 + rnd(20)); const kind = rnd(4); const rep = kind === 1; const ad = kind === 2;
        s += `insert into events (user_id,kind,title,date,start_min,end_min,repeat_days,repeat_until,exceptions,all_day,blocks_day) values ('${u}','personal','비밀제목','${day(rnd(15) - 1)}',${ad ? 0 : a},${ad ? 1440 : z},${rep ? `'{${rnd(7)},${rnd(7)}}'` : "null"},${rep && rnd(2) ? `'${day(9)}'` : "null"},'{}',${ad},${ad && rnd(2) ? "true" : "false"});`; }
      if (rnd(2)) s += `insert into response_days (room_id,user_id,date,state) values ('${id}','${u}','${day(rnd(14))}','off') on conflict do nothing;`;
    }
    psql(`set session_replication_role = replica; ${s}`);
    const o = rows(id); const text = q(A, `select room_busy('${id}')`); const masked = JSON.parse(text) as BusyRow[];
    for (const ut of [true, false]) assert.equal(calc(o, masked, ut), calc(o, o.raw, ut), `방 ${k} ${ut}`);
    const ids = psql(`select string_agg(id::text, ',') from events where user_id <> '${A}'`).split(",");
    assert.ok(ids.every((x) => !text.includes(x)) && !text.includes("비밀제목"));
    for (const m of masked) if (m.user_id !== A) { hidden++; assert.ok(m.events.every((e) => e.repeat_days === null && e.kind === "personal")); }
  }
  assert.equal(hidden, 180);
  psql(`set session_replication_role = replica; delete from rooms where invite_code like 'mask%'; delete from availability; delete from response_days; delete from room_members; delete from events; delete from day_offs`);
});

test("홈 설정 없이 처음 제출: 고른 날만 들어가고 나머지는 불가능으로 바꾸지 않음", () => {
  const r = mk(2, true); join(r, B);
  bad(B, `select save_room_response('${r}','[]',0)`, /하나 이상/);
  assert.equal(cnt(`availability where room_id='${r}' and user_id='${B}'`), 0);
  const x = save(r, B, [{ days: [day(2), day(3)], kind: "all" }, { days: [day(4)], kind: "time", start: 1200, end: 1440 }]);
  assert.equal(x.change, null); assert.ok(can(r, B, day(2), 0, 240)); assert.ok(can(r, B, day(4), 1200, 240)); assert.ok(!can(r, B, day(4), 600, 240)); assert.ok(!can(r, B, day(5), 600, 240));
  assert.equal(psql(`select count(*) from response_days where room_id='${r}' and user_id='${B}' and state='unset'`), "11");
});

test("섞인 저장은 전부 되거나 전부 안 됨, 되돌리기 한 번, 다른 기기 충돌, 동시에 두 번", async () => {
  const r = mk(2, true); join(r, B); save(r, B, [{ days: allDays, kind: "all" }]);
  const snap = () => psql(`select md5(string_agg(x, '|' order by x)) from (select date||':'||start_min||'-'||end_min||kind x from availability where room_id='${r}' and user_id='${B}' union all select date||state||pinned from response_days where room_id='${r}' and user_id='${B}') z`);
  const s0 = snap(), v0 = rev(r, B);
  bad(B, `select save_room_response('${r}','[{"days":["${day(2)}"],"kind":"off"},{"days":["${day(3)}"],"kind":"time","start":10,"end":5}]',${v0})`, /시간을 확인/);
  bad(B, `select save_room_response('${r}','[{"days":["${day(2)}"],"kind":"off"},{"days":["${day(2)}"],"kind":"all"}]',${v0})`, /날짜를 확인/);
  bad(B, `select save_room_response('${r}','[{"days":["${day(20)}"],"kind":"off"}]',${v0})`, /날짜를 확인/);
  bad(C, `select save_room_response('${r}','[{"days":["${day(2)}"],"kind":"off"}]',0)`, /not a member/);
  assert.equal(snap(), s0);
  const x = save(r, B, [{ days: [day(2), day(5)], kind: "off" }, { days: [day(3)], kind: "time", start: 1140, end: 1440 }]);
  assert.ok(!can(r, B, day(2), 600, 240) && can(r, B, day(3), 1140, 240) && !can(r, B, day(3), 600, 240) && can(r, B, day(6), 600, 240));
  const s1 = snap();
  bad(B, `select save_room_response('${r}','[{"days":["${day(9)}"],"kind":"off"}]',${v0})`, /다른 기기/); assert.equal(snap(), s1);
  q(B, `select undo_avail_change('${x.change}')`); assert.equal(snap(), s0); assert.equal(Number(rev(r, B)), x.rev + 1); bad(B, `select save_room_response('${r}','[{"days":["${day(9)}"],"kind":"off"}]',${x.rev})`, /다른 기기/);
  const v = rev(r, B); const run = () => new Promise<number>((ok) => { const p = spawn("psql", [...conn, "-c", as(B, `select save_room_response('${r}','[{"days":["${day(9)}"],"kind":"off"}]',${v})`)], { stdio: "ignore" }); p.on("exit", (c) => ok(c ?? 1)); });
  assert.deepEqual((await Promise.all([run(), run()])).sort((a, b) => a - b).map((c) => (c ? 1 : 0)), [0, 1]);
});

test("응답 요청·확정: 방장만, 하루 한 번, 모두 응답해야 확정, 두 번 눌러도 일정 하나", () => {
  const r = mk(3, false); join(r, B); join(r, C); save(r, A, [{ days: allDays, kind: "all" }]); save(r, B, [{ days: allDays, kind: "all" }]);
  bad(B, `select ask_response('${r}')`, /방장만/);
  assert.equal(q(A, `select ask_response('${r}')`), "1"); assert.equal(q(A, `select ask_response('${r}')`), "0");
  assert.equal(cnt(`notifications where room_id='${r}' and type='submit_reminder'`), 1); assert.equal(cnt(`availability where room_id='${r}' and user_id='${C}'`), 0);
  bad(A, `select confirm_room('${r}','${day(3)}',0)`, /모두 응답/);
  save(r, C, [{ days: [day(3)], kind: "all" }]);
  bad(B, `select confirm_room('${r}','${day(3)}',0)`, /host only/); bad(A, `select confirm_room('${r}','${day(20)}',0)`, /날짜를 확인/);
  q(A, `select confirm_room('${r}','${day(3)}',0)`); q(A, `select confirm_room('${r}','${day(3)}',0)`);
  assert.equal(cnt(`events where meeting_room_id='${r}'`), 3); assert.equal(psql(`select use_time from rooms where id='${r}'`), "f"); bad(A, `select confirm_room('${r}','${day(4)}',0)`, /이미 확정/);
  bad(C, `select save_room_response('${r}','[{"days":["${day(3)}"],"kind":"off"}]',${rev(r, C)})`, /이미 확정/);
});

test("방장이 직접 정하기: 추천·응답·기간과 상관없이 확정, 응답은 그대로, 방장만, 지난 날·혼자는 안 됨", () => {
  const r = mk(3, true); const go = (d: string, x = "1200,false") => `select confirm_room('${r}','${d}',${x},true)`;
  bad(A, go(day(3)), /참여자가 들어온/); join(r, B); join(r, C);
  save(r, A, [{ days: allDays, kind: "all" }]); save(r, B, [{ days: [day(5)], kind: "all" }]);
  const h = () => psql(`select md5(string_agg(to_jsonb(a)::text,'|' order by id)) from availability a where room_id='${r}'`), h0 = h();
  bad(B, go(day(3)), /host only/); bad(A, go(day(-1)), /날짜를 확인/); bad(A, go(day(500)), /날짜를 확인/); bad(A, go(day(3), "1205,false"), /bad start/); bad(A, `select confirm_room('${r}','${day(3)}',1200,false)`, /모두 응답/);
  assert.equal(psql(`select confirmed_date is null and use_time from rooms where id='${r}'`), "t");
  q(A, go(day(20)));
  assert.equal(psql(`select string_agg(date||':'||start_min||'-'||end_min, ',') from events where meeting_room_id='${r}'`), Array(3).fill(`${day(20)}:1200-1440`).join(","));
  assert.equal(cnt(`notifications where room_id='${r}' and type='confirmed'`), 2); assert.equal(h(), h0);
  q(A, `select cancel_confirm('${r}')`); assert.equal(h(), h0); q(A, go(day(3), "0,true"));
  assert.equal(psql(`select string_agg(distinct date||':'||all_day, ',') from events where meeting_room_id='${r}'`), `${day(3)}:true`);
});

test("확정: 날짜만 방에서 시간 고르기, 시간 방에서 시간은 나중에, 실패하면 방 설정 그대로", () => {
  const a = mk(2, false); join(a, B); const b = mk(2, true); join(b, B);
  bad(A, `select confirm_room('${a}','${day(6)}',1140,false)`, /모두 응답/); assert.equal(psql(`select use_time from rooms where id='${a}'`), "f");
  for (const r of [a, b]) for (const u of [A, B]) save(r, u, [{ days: allDays, kind: "all" }]);
  q(A, `select confirm_room('${a}','${day(6)}',1140,false)`); q(A, `select confirm_room('${b}','${day(7)}',1140,true)`);
  assert.equal(psql(`select string_agg(distinct all_day||':'||start_min||'-'||end_min, ',') from events where meeting_room_id='${a}'`), "false:1140-1380");
  assert.equal(psql(`select string_agg(distinct all_day||':'||start_min||'-'||end_min, ',') from events where meeting_room_id='${b}'`), "true:0-1440");
  const n = cnt(`availability where room_id='${b}'`); q(A, `select cancel_confirm('${b}')`); assert.equal(cnt(`availability where room_id='${b}'`), n); assert.equal(cnt(`events where meeting_room_id='${b}'`), 0);
});

test("개편 전 응답을 홈과 연결하기: 고친 날은 그대로, 바로 되돌리면 한 줄도 안 달라짐", () => {
  const r = mk(2, true); join(r, D);
  q(D, `select submit_room_times('${r}','${JSON.stringify([2, 3, 5, 8].flatMap((d) => [{ date: day(d), start_min: 1080, end_min: 1440 }, { date: day(d + 1), start_min: 0, end_min: 120 }]))}'::jsonb)`);
  q(D, `select save_room_days('${r}',array['${day(5)}']::date[],'time',600,900,'[]')`);
  bad(D, `select link_room_home('${r}')`, /모임 가능일을 정해/); bad(C, `select link_room_home('${r}')`, /not a member/);
  psql(`update user_settings set routine='[{"days":[0,1,2,3,4,5,6],"start":780,"end":1320}]', apply_events=false where user_id='${D}'`);
  const snap = () => psql(`select concat((select json_agg(json_build_array(date,start_min,end_min,kind) order by date,start_min) from availability where room_id='${r}' and user_id='${D}'),(select json_agg(x order by date) from response_days x where room_id='${r}' and user_id='${D}'),(select json_build_array(linked_at,apply_events) from room_members where room_id='${r}' and user_id='${D}'))`);
  const s0 = snap(); let id = q(D, `select link_room_home('${r}')`);
  assert.ok(can(r, D, day(6), 780, 240)); assert.ok(can(r, D, day(5), 600, 240) && !can(r, D, day(5), 1080, 240));
  bad(D, `select link_room_home('${r}')`, /이미/); bad(C, `select undo_link('${id}')`, /되돌릴 수 없/);
  q(D, `select undo_link('${id}')`); assert.equal(snap(), s0);
  id = q(D, `select link_room_home('${r}')`); save(r, D, [{ days: [day(7)], kind: "off" }]); const s1 = snap();
  bad(D, `select undo_link('${id}')`, /다시 바뀐/); assert.equal(snap(), s1);
});

test("되돌려도 응답이 그대로 남고 예전 확정이 다시 됨", () => {
  const sum = () => psql(`select md5(concat((select json_agg(a order by id) from availability a),(select json_agg(r order by room_id,user_id,date) from response_days r),(select json_agg(m order by room_id,user_id) from room_members m),(select json_agg(e order by id) from events e)))`);
  const s = sum(); for (const f of ["rollback/0039.sql"]) file(f);
  assert.equal(sum(), s);
  assert.equal(psql(`select has_function_privilege('authenticated','confirm_room(uuid,date,int)','execute') and not has_function_privilege('anon','confirm_room(uuid,date,int)','execute')`), "t");
});
