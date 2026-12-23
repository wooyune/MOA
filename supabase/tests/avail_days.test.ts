import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { computeRoom } from "../../lib/room";
import { guestMember } from "../../lib/roomGuests";
import type { BusyRow } from "../../lib/room";
import type { RoomWithMembers } from "../../lib/rooms";
import { A, B, C, D, DB, apply, as, bad, but, calc, code, day, dl, dw, edit, ev, file, home, join, load, mk, psql, q, routine, starts, t, undo } from "./helpers";

let legacy = "", legacy2 = "", before: unknown;
test("0 개편 전 데이터 → 0037 적용 전후 추천이 같음", () => {
  for (const u of [A, B, C, D]) psql(`insert into auth.users(id,email,aud,role) values('${u}','${u}@example.test','authenticated','authenticated')`);
  psql(`update user_settings set routine=${routine(1140, 1320)} where user_id in ('${A}','${B}')`);
  psql(`update user_settings set routine=${routine(1200, 1380)} where user_id='${C}'`);
  psql(`insert into day_offs values('${A}','${day(3)}'),('${B}','${day(4)}'),('${A}','${day(0)}')`);
  ev(A, 5, 1080, 1260); ev(B, 2, 1200, 1320, "스터디", `{${dw(2)}}`); ev(A, 7, 1380, 1560, "심야");
  legacy = mk(A, "옛방"); legacy2 = mk(A, "옛방2");
  for (const r of [legacy, legacy2]) { join(B, r); q(B, `select register_room('${r}')`); join(C, r); q(C, `select register_room('${r}')`); }
  // 방에서 직접 고친 흔적: 6일 10~18시로, 옛 화면 방식(직접 쓰기)
  q(A, `delete from availability where room_id='${legacy}' and user_id='${A}' and date='${day(6)}'; insert into availability(room_id,user_id,date,start_min,end_min) values('${legacy}','${A}','${day(6)}',0,120),('${legacy}','${A}','${day(6)}',600,1080)`);
  psql(`update rooms set allow_guests=true, capacity=4 where id='${legacy2}'`);
  const gid = JSON.parse(psql(`set role service_role; select guest_access('${code(legacy2)}','join','','손님',null)`)); const gv = () => JSON.parse(psql(`set role service_role; select guest_access('${code(legacy2)}','read','${gid.session}','',null)`));
  psql(`set role service_role; select guest_access('${code(legacy2)}','save','${gid.session}','','[{"date":"${day(2)}","start_min":1140,"end_min":1440}]')`);
  const gcalc = () => { const o = gv(); const ms = [...o.members.map((m: { id: string; submitted: boolean }) => guestMember("g", { id: m.id, nickname: m.id, joined_at: t, submitted_at: m.submitted ? t : null })), ...o.guests.map((x: never) => guestMember("g", x))]; const c = computeRoom({ ...o.room, room_members: ms } as RoomWithMembers, ms, [...o.avail, ...o.guests.flatMap((x: { id: string; slots: [] }) => (x.slots ?? []).map((s: object) => ({ ...s, user_id: x.id })))], o.busy); return [c.candidates, [...c.stats.values()]]; };
  const g0 = gcalc(); assert.ok((g0[1] as { n: number }[])[0].n === 4);
  before = [legacy, legacy2].map((r) => calc(r, B));
  const rows = psql("select md5(string_agg(a::text,'' order by id)) from availability a");
  file("migrations/0037_avail_days.sql", "migrations/0038_period_events.sql");
  assert.deepEqual([legacy, legacy2].map((r) => calc(r, B)), before);
  assert.equal(psql("select md5(string_agg(a::text,'' order by id)) from availability a"), rows);
  assert.deepEqual(gcalc(), g0, "게스트 화면의 추천도 같음");
  assert.equal(psql(`select count(*) from room_members where linked_at is not null`), "0");
});
test("1 보호: 불가능 유지·추가·해제·온라인만 복원 모두 '반영 안 함'이면 결과가 그대로", () => {
  const s = calc(legacy, B);
  home(A, [8, 9], "both", "off"); assert.deepEqual(calc(legacy, B), s, "추가");
  home(A, [3], "online", "base"); assert.deepEqual(calc(legacy, B), s, "온라인만 복원");
  assert.equal(psql(`select string_agg(mode||kind,'') from avail_days where user_id='${A}' and date='${day(3)}'`), "offlineoff");
  home(A, [3, 8, 9], "both", "base"); assert.deepEqual(calc(legacy, B), s, "해제");
  home(A, [3], "both", "off"); assert.deepEqual(calc(legacy, B), s, "유지");
});
test("2 이번 변경만 반영: 고른 방의 그 날짜만, 이후 변경은 안 따라감, 이웃한 날도 그대로", () => {
  const a = starts(legacy, A), a2 = starts(legacy2, A);
  home(A, [10], "both", "off", null, null, "[]", [legacy]);
  assert.deepEqual(but(starts(legacy, A), a), [9, 10]); // 9일은 자정을 넘겨야 하는 시작만 빠짐(지금 규칙과 같음)
  assert.deepEqual(starts(legacy2, A), a2);
  home(A, [10], "both", "base"); assert.deepEqual(but(starts(legacy, A), a), [9, 10], "묻고 고르지 않으면 안 따라감");
  home(A, [10], "both", "off", null, null, "[]", [legacy]);
  home(A, [10], "both", "base", null, null, "[]", [legacy]); assert.deepEqual(starts(legacy, A), a, "풀면 원래 응답으로");
  home(A, [11], "online", "time", 600, 900, "[]", [legacy]);
  assert.deepEqual(but(starts(legacy, A), a), [11]); assert.equal(starts(legacy, A)[10], "10,10.5,11");
  home(A, [11], "offline", "time", 600, 1200, "[]", [legacy]); assert.equal(starts(legacy, A)[10], "10,10.5,11", "오프라인 변경은 영향 없음");
});
test("3 응답 전체 되돌리기 뒤에는 계속 따라감", () => {
  edit(A, legacy2, [6], "time", 600, 900);
  q(A, `select restore_room_days('${legacy2}')`);
  const a = starts(legacy2, A); assert.equal(a[5], "10,10.5,11", "방에서 고친 날은 남음");
  home(A, [2, 6], "both", "off"); assert.deepEqual(but(starts(legacy2, A), a).includes(2), true); assert.equal(starts(legacy2, A)[1], "");
  assert.equal(starts(legacy2, A)[5], "10,10.5,11", "홈에서 불가능으로 해도 방에서 고친 날 유지");
  home(A, [2, 6], "both", "base"); assert.deepEqual(starts(legacy2, A), a);
});
let on = "", of = "";
test("4 온라인·오프라인 분리, 오프라인 설정이 없으면 제출 안 됨(방장 포함)", () => {
  on = mk(B, "온", ",'online'"); of = mk(B, "오프", ",'offline'");
  assert.equal(psql(`select submitted_at is null and linked_at is null from room_members where room_id='${of}'`), "t");
  assert.equal(psql(`select submitted_at is not null and linked_at is not null from room_members where room_id='${on}'`), "t");
  bad(B, `select register_room('${of}')`, /먼저 모임 가능일/);
  home(B, [5, 6], "offline", "time", 780, 1080); home(B, [7], "offline", "off");
  q(B, `select register_room('${of}')`);
  const o = load(of, B); const mine = o.busy.find((x) => x.user_id === B) as BusyRow & { unset: string[] };
  assert.deepEqual(mine.day_offs, [day(4), day(7)]); assert.ok(mine.unset.includes(day(8)) && !mine.unset.includes(day(7)) && !mine.unset.includes(day(5)));
  assert.deepEqual(starts(of, B).map((x, i) => (x ? i + 1 : 0)).filter(Boolean), [5, 6]);
  const s = starts(on, B); home(B, [9], "offline", "all"); assert.deepEqual(starts(on, B), s); assert.ok(starts(of, B)[8].endsWith("23.5"));
  psql(`update user_settings set routine_offline=${routine(720, 780)} where user_id='${B}'`);
  assert.equal(starts(of, B)[7], "12,12.5,13"); assert.equal(starts(of, B)[4], "13,13.5,14", "직접 정한 날은 그대로"); assert.deepEqual(starts(on, B), s);
});
test("5 일정 포함: 개별 선택, 새로 추가·변경된 일정은 다시 빠짐, 확정 모임은 늘 빠짐", () => {
  const e1 = ev(B, 10, 1140, 1200, "저녁"), e2 = ev(B, 10, 1320, 1380, "통화");
  const k = (id: string, s: number, e: number) => JSON.stringify([{ id, date: day(10), s, e }]);
  home(B, [10], "online", "time", 1080, 1440, k(e1, 1140, 1200)); assert.equal(starts(on, B)[9], "18", "e1만 포함");
  const e3 = ev(B, 10, 1080, 1140, "새 일정"); assert.equal(starts(on, B)[9], "", "나중에 넣은 일정은 자동으로 빠짐");
  psql(`delete from events where id in ('${e3}','${e2}')`); assert.equal(starts(on, B)[9], "18,18.5,19,19.5,20");
  psql(`update events set start_min=1200,end_min=1260 where id='${e1}'`); assert.equal(starts(on, B)[9], "", "시간을 옮긴 일정도 다시 빠짐");
  bad(B, `select set_home_days(array['${day(10)}']::date[],'online','all',null,null,'${k(e1, 1140, 1200)}')`, /그사이 일정이 바뀌었어요/);
  const me = psql(`insert into events(user_id,kind,title,date,start_min,end_min,all_day,blocks_day) values('${B}','meeting','확정','${day(10)}',0,1440,true,true) returning id`);
  bad(B, `select set_home_days(array['${day(10)}']::date[],'online','all',null,null,'${k(me, 0, 1440)}')`, /그사이/);
  edit(B, on, [10], "all"); assert.equal(starts(on, B)[9], "", "날짜만 확정한 모임은 하루 전체");
  psql(`delete from events where id in ('${me}','${e1}')`);
  // 반복 일정은 그 회차만
  const w = ev(B, 4, 1140, 1200, "반복", `{${[0, 1, 2, 3, 4, 5, 6]}}`);
  edit(B, on, [11], "time", 1080, 1440, JSON.stringify([{ id: w, date: day(11), s: 1140, e: 1200 }]));
  assert.equal(starts(on, B)[10], "18,18.5,19,19.5,20"); assert.notEqual(starts(on, B)[7].split(",")[0], "19"); psql(`delete from events where id='${w}'`);
});
test("6 자동 반영 끄기: 따라가는 응답만, 확정 모임·불가능·방에서 고친 날·보호된 응답은 유지", () => {
  const r = mk(B, "반영", ",'online'"); ev(B, 5, 1140, 1440, "일정"); ev(B, 6, 1140, 1440, "일정");
  psql(`insert into events(user_id,kind,title,date,start_min,end_min) values('${B}','meeting','확정','${day(8)}',1140,1440)`);
  home(B, [9], "both", "off"); edit(B, r, [6], "time", 1140, 1560);
  const s = starts(r, B), leg = calc(legacy, B); assert.equal(s[4], ""); assert.equal(s[5], "");
  const pv = JSON.parse(q(B, `select json_agg(p) from preview_apply_events() p`)) as { room_id: string; follows: boolean; days: number; pinned: number }[];
  assert.equal(pv.find((x) => x.room_id === legacy)!.follows, false); assert.equal(pv.find((x) => x.room_id === legacy)!.days, 0);
  q(B, `update user_settings set apply_events=false where user_id='${B}'`);
  const z = starts(r, B); assert.equal(z[4], "19,19.5,20,20.5,21,21.5,22"); assert.equal(z[5], "", "고친 날 유지"); assert.equal(z[7], "", "확정 모임"); assert.equal(z[8], "", "불가능");
  const n = pv.find((x) => x.room_id === r)!.days; assert.ok(but(z, s).length > 0 && but(z, s).length <= n, "미리보기는 최대 날 수"); assert.deepEqual(calc(legacy, B), leg);
  assert.equal(psql(`select count(*) from events where user_id='${B}' and title='일정'`), "2");
  q(B, `update user_settings set apply_events=true where user_id='${B}'`); assert.deepEqual(starts(r, B), s);
});
test("7 자정 넘김: 다음 날의 불가능·확정 모임·직접 수정·복원", () => {
  const r = mk(C, "밤", ",'online'"); const base = starts(r, C);
  home(C, [3], "online", "time", 1140, 1560); assert.equal(starts(r, C)[2], "19,19.5,20,20.5,21,21.5,22");
  home(C, [4], "online", "off"); assert.equal(starts(r, C)[2], "19,19.5,20", "다음 날이 불가능이면 자정까지"); assert.equal(starts(r, C)[3], "");
  home(C, [4], "online", "time", 600, 900); assert.equal(starts(r, C)[2], "19,19.5,20,20.5,21,21.5,22"); assert.equal(starts(r, C)[3], "10,10.5,11");
  edit(C, r, [4], "time", 720, 960); assert.equal(starts(r, C)[2], "19,19.5,20,20.5,21,21.5,22"); assert.equal(starts(r, C)[3], "12");
  const m = psql(`insert into events(user_id,kind,title,date,start_min,end_min) values('${C}','meeting','확정','${day(4)}',60,180) returning id`);
  assert.equal(starts(r, C)[2], "19,19.5,20,20.5,21", "다음 날 01시 확정 모임 앞까지"); psql(`delete from events where id='${m}'`);
  home(C, [3, 4], "online", "base"); q(C, `select restore_room_days('${r}',array['${day(4)}']::date[])`); assert.deepEqual(starts(r, C), base);
  // 옛 응답은 새벽이 다음 날 줄에 있음: 다음 날을 바꿔도 전날이 그대로
  const l = starts(legacy, C); edit(C, legacy, [5], "time", 600, 900); assert.deepEqual(but(starts(legacy, C), l), [5]);
  const dates = (u: object) => computeRoomDates(legacy, C, u); assert.ok(dates({ use_time: false }).includes(day(5)));
});
const computeRoomDates = (r: string, u: string, p: object) => { const o = load(r, u); const c = computeRoom({ ...o.room, ...p } as RoomWithMembers, o.room.room_members, o.avail, o.busy); return [...c.stats.values()].filter((s) => s.best > 0).map((s) => s.date); };
test("8 저장은 전부 아니면 전무, 되돌리기는 이후 수정을 덮지 않음", () => {
  const snap = () => psql(`select md5(coalesce((select string_agg(a::text,'' order by a::text) from avail_days a),'')||coalesce((select string_agg(a::text,'' order by a::text) from day_offs a),'')||(select string_agg((to_jsonb(a)-'id')::text,'' order by (to_jsonb(a)-'id')::text) from availability a)||(select string_agg(a::text,'' order by a::text) from response_days a))`);
  const s0 = snap();
  bad(A, `select set_home_days(array['${day(2)}','${day(5)}']::date[],'both','time',1140,1155)`, /시간을 확인/); assert.equal(snap(), s0);
  const hh = home(A, [7, 8, 9], "both", "off"), s1 = snap();
  psql(`create function boom() returns trigger language plpgsql as $$ begin if new.date='${day(9)}' and new.state='off' then raise exception 'boom'; end if; return new; end $$; create trigger boom before insert on response_days for each row execute function boom()`);
  bad(A, `select apply_home_days(${dl([7, 8, 9])},array['${legacy}','${legacy2}']::uuid[])`, /boom/); assert.equal(snap(), s1, "응답 반영도 중간 실패면 그대로"); undo(A, hh); assert.equal(snap(), s0);
  bad(A, `select set_home_days(array['${day(7)}','${day(8)}','${day(9)}']::date[],'both','off',null,null,'[]')`, /boom/); assert.equal(snap(), s0, "중간 실패면 하나도 안 바뀜");
  psql("drop trigger boom on response_days; drop function boom()");
  const c0 = home(A, [7, 8], "both", "off"), sh = snap(), c1 = apply(A, [7, 8], [legacy, legacy2]); assert.notEqual(snap(), sh); undo(A, c1); assert.equal(snap(), sh); undo(A, c0); assert.equal(snap(), s0, "여러 날·여러 방이 한 번에 돌아감");
  const c2 = home(A, [7, 8], "both", "off"); home(A, [8], "online", "all"); const s2 = snap(); bad(A, `select undo_avail_change('${c2}')`, /다시 바뀐 날짜/); assert.equal(snap(), s2);
  const c3 = home(A, [9], "both", "off"); home(A, [10], "both", "off"); undo(A, c3); assert.equal(psql(`select count(*) from day_offs where user_id='${A}' and date='${day(10)}'`), "1", "다른 날의 이후 수정은 남음");
  bad(B, `select undo_avail_change('${c2}')`, /되돌릴 수 없어요/);
  const s3 = starts(legacy, A); const c4 = edit(A, legacy, [4], "off"); assert.equal(starts(legacy, A)[3], ""); undo(A, c4); assert.deepEqual(starts(legacy, A), s3);
});
test("9 두 기기가 동시에 저장", async () => {
  const run = (sql: string) => new Promise<number>((ok) => spawn("psql", ["-h", "/tmp", "-p", "5499", "-U", "postgres", "-d", DB, "-AtqX", "-v", "ON_ERROR_STOP=1", "-c", as(C, sql)]).on("close", (c) => ok(c ?? 1)));
  const jobs = Array.from({ length: 24 }, (_, i) => run(i % 3 === 0 ? `select save_room_days('${legacy}',array['${day(1 + (i % 12))}']::date[],'time',600,900)` : `select set_home_days(array(select '${t}'::date+g from generate_series(1,12) g),'${i % 2 ? "both" : "online"}','${i % 4 ? "off" : "all"}',null,null,'[]'); select apply_home_days(array(select '${t}'::date+g from generate_series(1,12) g),array['${legacy}','${legacy2}']::uuid[])`));
  assert.deepEqual([...new Set(await Promise.all(jobs))], [0]);
  assert.equal(psql(`select count(*) from (select 1 from availability where kind='free' group by room_id,user_id,date,start_min having count(*)>1) x`), "0", "겹친 줄 없음");
});
test("10 옛 화면: 응답을 통째로 지우고 다시 쓰기가 막히고, 응답은 그대로", () => {
  psql("insert into app_config values('block_old_writes','on')");
  const n = psql(`select md5(string_agg(a::text,'' order by id)) from availability a`);
  bad(A, `delete from availability where room_id='${legacy}' and user_id='${A}' and kind='free'`, /새 버전이 나왔어요/);
  bad(A, `insert into availability(room_id,user_id,date,start_min,end_min) values('${legacy}','${A}','${day(1)}',0,60)`, /새 버전/);
  assert.equal(psql(`select md5(string_agg(a::text,'' order by id)) from availability a`), n);
  const r = mk(A, "직접", ",'offline'"); q(A, `select submit_room_times('${r}','[{"date":"${day(2)}","start_min":600,"end_min":900}]')`); assert.equal(starts(r, A)[1], "10,10.5,11", "직접 입력 제출은 됨");
  assert.equal(psql(`select linked_at is null from room_members where room_id='${r}' and user_id='${A}'`), "t");
  // 옛 홈의 종일 불가능은 옛 화면이 약속한 대로 모든 방에, 방에서 고친 날은 유지
  edit(A, legacy, [12], "all"); q(A, `insert into day_offs(user_id,date) values('${A}','${day(1)}'),('${A}','${day(12)}')`);
  assert.equal(starts(legacy, A)[0], ""); assert.notEqual(starts(legacy, A)[11], ""); q(A, `delete from day_offs where date in ('${day(1)}','${day(12)}')`); assert.notEqual(starts(legacy, A)[0], "");
  psql("update app_config set value='off' where key='block_old_writes'"); q(A, `insert into availability(room_id,user_id,date,start_min,end_min) values('${legacy}','${A}','${day(1)}',0,60)`);
  psql(`delete from availability where end_min=60; update app_config set value='on' where key='block_old_writes'`);
});
test("11 권한: 남의 설정·표시를 읽거나 쓸 수 없음, 비로그인 차단", () => {
  assert.equal(q(D, `select (select count(*) from avail_days)+(select count(*) from response_days)`), "0");
  bad(D, `select save_room_days('${legacy}',array['${day(2)}']::date[],'off')`, /not a member/); bad(D, `select room_busy('${legacy}')`, /not a member/);
  bad(A, `insert into avail_days(user_id,date,mode,kind) values('${B}','${day(2)}','online','off')`, /permission denied/); bad(A, `update response_days set pinned=false`, /permission denied/); bad(A, `select * from avail_changes`, /permission denied/);
  bad(A, `select _put_day(r,'${B}','${day(2)}','off',null,null,'[]',true,true) from rooms r`, /permission denied/); bad(A, `select _busy_of('${legacy}','${B}')`, /permission denied/);
  bad(B, `select set_room_mode('${legacy}','offline')`, /방장만/);
  for (const f of psql(`select string_agg(p.oid::regprocedure::text,'|') from pg_proc p where pronamespace='public'::regnamespace and proname in ('set_home_days','apply_home_days','save_room_days','restore_room_days','undo_avail_change','set_room_mode','preview_apply_events','_busy_of','_sync_home','_snap')`).split("|")) assert.equal(psql(`select has_function_privilege('anon','${f}','execute')`), "f", f);
  assert.ok(!JSON.stringify(load(legacy, C).busy).includes("title"));
});
test("12 방식 지정: 낸 응답은 그대로, 오프라인으로 정하면 연결이 끊김", () => {
  const r = mk(A, "미정"); const s = starts(r, A); assert.notEqual(s[0], ""); q(A, `select set_room_mode('${r}','offline')`); assert.deepEqual(starts(r, A), s);
  assert.equal(psql(`select linked_at is null from room_members where room_id='${r}'`), "t"); home(A, [1], "both", "off"); assert.deepEqual(starts(r, A), s); home(A, [1], "both", "base");
  assert.equal(psql(`select count(*) from rooms where name='옛방' and meet_mode is null`), "1");
});
test("13 확정·다시 협의·플레이타임 변경·탈퇴", () => {
  home(C, [1,2,3,4,5,6,7,8,9,10,11,12], "both", "base"); const r = mk(C, "흐름", ",'online'"); q(C, `select set_room_time('${r}',true,120,null,null)`); assert.equal(starts(r, C)[0], "20,20.5,21,21.5,22,22.5,23");
  psql(`update rooms set confirmed_date='${day(2)}',confirmed_start=1200 where id='${r}'`); home(C, [6], "online", "off"); psql(`update rooms set confirmed_date=null,confirmed_start=null where id='${r}'`); assert.equal(starts(r, C)[5], "", "다시 열리면 그사이 홈 값을 받음");
  psql(`insert into day_offs values('${C}','${day(11)}') on conflict do nothing; delete from auth.users where id='${C}'`); assert.equal(psql(`select (select count(*) from avail_days where user_id='${C}')+(select count(*) from response_days where user_id='${C}')+(select count(*) from availability where user_id='${C}')`), "0");
});
test("14 추천 후보 [안 돼요]: 그 시간만 빠지고 고친 날로 표시, 홈은 그대로, 되돌리기", () => {
  q(B, `update user_settings set routine=${routine(600, 1320)} where user_id='${B}'`);
  const r = mk(B, "안돼요", ",'online'"), base = starts(r, B); assert.equal(base[2].split(",")[0], "10");
  const id = q(B, `select decline_room_time('${r}','${day(3)}',${19 * 60})`), after = starts(r, B);
  assert.ok(!after[2].split(",").includes("19")); assert.ok(after[2].split(",").includes("10")); assert.ok(but(after, base).every((d) => d >= 2 && d <= 4));
  assert.equal(psql(`select string_agg((date-current_date)::text||pinned,',' order by date) from response_days where room_id='${r}' and user_id='${B}' and pinned`), "3true");
  assert.equal(psql(`select count(*) from avail_days where user_id='${B}' and date='${day(3)}'`), "0");
  undo(B, id); assert.deepEqual(starts(r, B), base);
  bad(A, `select decline_room_time('${r}','${day(3)}',${19 * 60})`, /not a member/); bad(B, `select decline_room_time('${r}','${day(3)}',${19 * 60 + 5})`, /날짜를 확인/);
});
test("15 되돌리기 SQL: 이전 함수로 돌아가고 응답·추천이 살아 있음", () => {
  psql("delete from app_config where key='block_old_writes'");
  const rows = psql("select md5(string_agg(a::text,'' order by id)) from availability a");
  file("rollback/0038.sql", "rollback/0037.sql");
  const h = "select string_agg(proname||md5(prosrc)||prosecdef::text||proacl::text,',' order by proname) from pg_proc where pronamespace='public'::regnamespace and proname in ('room_busy','guest_access','_prefill_member','create_room','submit_room_times','register_room')";
  assert.equal(psql(h), psql(h, "moa_before")); assert.equal(psql("select md5(string_agg(a::text,'' order by id)) from availability a"), rows);
  assert.ok(starts(legacy2, A).some(Boolean)); q(A, `delete from availability where room_id='${legacy}' and user_id='${A}'`); psql(`delete from auth.users where id='${B}'`);
});
