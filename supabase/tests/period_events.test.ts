import assert from "node:assert/strict";
import { test } from "node:test";
import { A, B, C, D, bad, but, calc, code, day, edit, ev, file, home, join, mk, psql, q, routine, starts } from "./helpers";

import { busyMap, periodDraft, periodOn, segmentsOn, untimedOn, hasEventOn, weekCellItems, type EventRow } from "../../lib/schedule";
import { upcomingFrom } from "../../lib/records/upcoming";
import { playMinutes } from "../../lib/records/types";
const E = (o: Partial<EventRow>): EventRow => ({ id: "x", kind: "personal", title: "제주도 여행", repeat_days: null, repeat_until: null, exceptions: null, date: "2026-07-20", start_min: 0, end_min: 1440, ...o });
const per = (from: string, to: string, time: { start: number; end: number } | null, o = {}) => { const d = periodDraft(from, to, time); assert.ok(d); return E({ ...d, ...o }); };
const span = (ev: EventRow, d: string) => { const p = periodOn(ev, d); return p && [p.start / 60, p.end / 60, p.nth, p.total].join(); };
/** 기간 일정 넣기 (앱이 보낼 값 그대로) */
const add = (u: string, a: number, b: number, time: { start: number; end: number } | null, o: { blocks?: boolean; cat?: string; title?: string } = {}) => {
  const d = periodDraft(day(a), day(b), time)!;
  return q(u, `insert into events(user_id,title,date,start_min,end_min,all_day,blocks_day,period_end_min,category_id,memo) values('${u}','${o.title ?? "여행"}','${d.date}',${d.start_min},${d.end_min},${d.all_day},${!!o.blocks},${d.period_end_min},${o.cat ? `'${o.cat}'` : "null"},'비밀 메모') returning id`);
};
const upd = (u: string, id: string, a: number, b: number, time: { start: number; end: number } | null) => { const d = periodDraft(day(a), day(b), time)!; q(u, `update events set date='${d.date}',start_min=${d.start_min},end_min=${d.end_min},all_day=${d.all_day},period_end_min=${d.period_end_min} where id='${id}'`); };

test("P1 화면 계산: 날짜별 시간, 며칠째, 끝 00:00, 24시간 이하는 지금 형식", () => {
  const a = per("2026-07-20", "2026-07-23", { start: 840, end: 1080 });
  assert.deepEqual(["2026-07-19", "2026-07-20", "2026-07-21", "2026-07-22", "2026-07-23", "2026-07-24"].map((d) => span(a, d)), [null, "14,24,1,4", "0,24,2,4", "0,24,3,4", "0,18,4,4", null]);
  assert.equal(span(per("2026-07-20", "2026-07-23", { start: 840, end: 0 }), "2026-07-23"), null);
  assert.equal(span(per("2026-07-20", "2026-07-23", { start: 840, end: 0 }), "2026-07-22"), "0,24,3,3");
  assert.deepEqual(periodDraft("2026-08-15", "2026-08-16", { start: 1200, end: 120 }), { date: "2026-08-15", start_min: 1200, end_min: 1560, all_day: false, period_end_min: null });
  assert.equal(periodDraft("2026-08-15", "2026-08-15", null)!.period_end_min, null);
  assert.equal(periodDraft("2026-08-15", "2026-08-14", null), null); assert.equal(periodDraft("2026-08-15", "2026-08-15", { start: 600, end: 600 }), null);
  assert.equal(periodDraft("2026-08-15", "2026-08-16", { start: 600, end: 600 })!.period_end_min, null, "딱 24시간"); assert.equal(periodDraft("2026-08-15", "2026-08-16", { start: 600, end: 630 })!.period_end_min, 2070);
});
test("P2 월말월초·연말연초·윤년", () => {
  const y = per("2026-12-30", "2027-01-03", null); assert.equal(span(y, "2026-12-31"), "0,24,2,5"); assert.equal(span(y, "2027-01-03"), "0,24,5,5"); assert.equal(span(y, "2027-01-04"), null);
  assert.equal(span(per("2028-02-28", "2028-03-01", null), "2028-03-01"), "0,24,3,3"); assert.equal(span(per("2027-02-28", "2027-03-01", null), "2027-03-01"), "0,24,2,2");
  assert.equal(span(per("2026-07-30", "2026-08-02", { start: 600, end: 600 }), "2026-08-02"), "0,10,4,4");
});
test("P3 목록·주 보기: 하루에 한 번만, 겹쳐도 확정 모임은 남음, 기존 일정은 그대로", () => {
  const a = per("2026-07-20", "2026-07-23", { start: 840, end: 1080 }), b = per("2026-07-21", "2026-07-25", null, { id: "b" }), n = E({ id: "n", start_min: 1080, end_min: 1140, date: "2026-07-21" });
  const m = E({ id: "m", kind: "meeting", start_min: 1200, end_min: 1440, date: "2026-07-21" }); const list = [a, b, n, m];
  assert.deepEqual(segmentsOn(list, "2026-07-21").map((s) => s.event.id), ["x", "n", "m"]); assert.deepEqual(untimedOn(list, "2026-07-24").map((e) => e.id), ["b"]);
  assert.ok(hasEventOn(list, "2026-07-22")); assert.ok(weekCellItems(list, "2026-07-21").items.some((i) => i.event.id === "m"));
  const o = E({ id: "o", start_min: 1200, end_min: 1560 }); assert.deepEqual(segmentsOn([o], "2026-07-21").map((s) => [s.start, s.end, s.continued]), [[0, 120, true]]);
  const bm = busyMap("2026-07-22", 4, [a], []); assert.deepEqual(bm.segmentsOn("2026-07-22"), [{ start: 0, end: 1440 }]); assert.deepEqual(bm.segmentsOn("2026-07-23"), [{ start: 0, end: 1080 }]); assert.deepEqual(bm.segmentsOn("2026-07-24"), []);
});
let r = "", off = "", legacy = "";
test("P4 0038 적용: 기존 일정·추천 그대로, 줄을 하나도 고치지 않음", () => {
  for (const u of [A, B, C, D]) psql(`insert into auth.users(id,email,aud,role) values('${u}','${u}@example.test','authenticated','authenticated')`);
  psql(`update user_settings set routine=${routine(1140, 1320)} where user_id in ('${A}','${B}')`);
  ev(A, 3, 1200, 1500, "자정"); ev(A, 2, 1140, 1200, "반복", "{0,3}"); psql(`insert into events(user_id,title,date,start_min,end_min,all_day,blocks_day) values('${A}','생일','${day(4)}',0,1440,true,true)`);
  legacy = q(A, `select create_room('옛방','g',240,'${day(1)}','${day(12)}',null,3,null,null,true)`); join(B, legacy); q(B, `select register_room('${legacy}')`);
  file("migrations/0037_avail_days.sql"); const b = calc(legacy, A), hs = () => psql("select md5(string_agg((to_jsonb(e) - 'period_end_min')::text, '|' order by id)), count(*) from events e"), h = hs();
  file("migrations/0038_period_events.sql"); assert.deepEqual(calc(legacy, A), b); assert.equal(hs(), h);
  psql(`delete from events where user_id='${A}'`);
  r = mk(A, "온라인", ",'online'"); psql(`update user_settings set routine_offline=${routine(600, 1200)} where user_id='${A}'`); off = mk(A, "오프라인", ",'offline'");
});
test("P5 시간 있는 기간: 온·오프라인 모두 그날 몫만 빠지고, 날짜만 방도 맞음", () => {
  const s0 = starts(r, A), o0 = starts(off, A);
  const id = add(A, 3, 6, { start: 840, end: 1080 }); const s = starts(r, A), o = starts(off, A);
  assert.deepEqual(but(s, s0), [3, 4, 5]); assert.equal(s[5], s0[5], "마지막 날 18시 이후는 그대로");
  assert.equal(o[2], "10", "14시 전에 끝나는 4시간"); assert.equal(o[3] + o[4], ""); assert.equal(o[5], "18,18.5,19,19.5,20");
  const d = (room: string) => starts(room, A, { use_time: false }).map((x, i) => (x === "" ? i + 1 : 0)).filter(Boolean); assert.deepEqual(d(off), [4, 5]);
  upd(A, id, 3, 4, { start: 840, end: 1080 }); assert.deepEqual(but(starts(r, A), s0), [3], "단축하면 그 일정으로 빠진 날만 돌아옴");
  upd(A, id, 3, 8, { start: 840, end: 0 }); assert.deepEqual(but(starts(r, A), s0), [3, 4, 5, 6, 7], "연장, 끝 00:00이면 8일은 그대로");
  q(A, `delete from events where id='${id}'`); assert.deepEqual(starts(r, A), s0); assert.deepEqual(starts(off, A), o0);
  assert.equal(psql(`select count(*) from day_offs`) + psql(`select count(*) from avail_days`) + psql(`select count(*) from response_days where pinned`), "000", "가능일 설정을 만들지 않음");
});
test("P6 시간 없는 기간: 영향 없음 / 기간 내내 불가능, 조율 기간보다 먼저 시작, 겹친 기간, 다른 설정 유지", () => {
  const s0 = starts(r, A); const a = add(A, 2, 5, null); assert.deepEqual(starts(r, A), s0); q(A, `update events set blocks_day=true where id='${a}'`); assert.deepEqual(but(starts(r, A), s0), [1, 2, 3, 4, 5].filter((x) => starts(r, A)[x - 1] !== s0[x - 1]));
  assert.deepEqual([2, 3, 4, 5].map((n) => starts(r, A)[n - 1]).join(""), "");
  const b = add(A, -20, 3, null, { blocks: true }); assert.equal(starts(r, A)[0], ""); q(A, `delete from events where id='${a}'`); assert.equal(starts(r, A)[2], ""); assert.equal(starts(r, A)[3], s0[3]);
  q(A, `delete from events where id='${b}'`); home(A, [4], "both", "off"); const m = psql(`insert into events(user_id,kind,title,date,start_min,end_min) values('${A}','meeting','확정','${day(5)}',1140,1440) returning id`);
  const s1 = starts(r, A), c = add(A, 3, 6, null, { blocks: true }); q(A, `delete from events where id='${c}'`); assert.deepEqual(starts(r, A), s1); assert.equal(s1[3] + s1[4], "");
  psql(`delete from events where id='${m}'`); home(A, [4], "both", "base"); assert.deepEqual(starts(r, A), s0);
});
test("P7 방에서 고친 날·일정 예외·자동 반영 끄기·개편 전 응답", () => {
  const s0 = starts(r, A), l0 = calc(legacy, A), id = add(A, 3, 6, { start: 840, end: 1080 });
  const k = (ds: [number, number, number][]) => JSON.stringify(ds.map(([d, s, e]) => ({ id, date: day(d), s, e })));
  edit(A, r, [4], "time", 1140, 1380, k([[4, 0, 1440]])); assert.equal(starts(r, A)[3], "19", "고른 날만 여행을 포함"); assert.equal(starts(r, A)[4], ""); assert.equal(starts(off, A)[3], "", "다른 방은 그대로");
  upd(A, id, 3, 9, { start: 840, end: 1080 }); assert.equal(starts(r, A)[3], "19", "그날 시간이 같으면 예외 유지"); upd(A, id, 3, 4, { start: 840, end: 1260 }); assert.equal(starts(r, A)[3], "", "그날 시간이 달라지면 다시 빠짐");
  bad(A, `select save_room_days('${r}',array['${day(4)}']::date[],'all',null,null,'${k([[4, 0, 1440]])}')`, /그사이 일정이 바뀌었어요/);
  assert.equal(psql(`select count(*) from response_days where room_id='${r}' and pinned`), "1", "고친 날 표시 유지");
  upd(A, id, 6, 9, { start: 840, end: 1080 }); const pv = JSON.parse(q(A, `select json_agg(p) from preview_apply_events() p`)) as { room_id: string; days: number }[];
  assert.equal(pv.find((x) => x.room_id === r)!.days, 3, "겹치는 6·7·8일만"); q(A, `update user_settings set apply_events=false where user_id='${A}'`);
  assert.deepEqual(but(starts(r, A), s0).filter((x) => x !== 4), []); q(A, `update user_settings set apply_events=true where user_id='${A}'`);
  assert.notDeepEqual(calc(legacy, A), l0, "개편 전 응답도 개인 일정은 지금처럼 빠짐"); q(A, `delete from events where id='${id}'`); assert.deepEqual(calc(legacy, A), l0);
});
test("P8 옛 앱: 첫날만 고친 제목은 저장, 시간·반복 변경은 막힘, 날짜 이동은 길이 유지, 방 계산은 맞음", () => {
  const id = add(A, 3, 6, { start: 840, end: 1080 }), old = (s: string) => `update events set ${s} where id='${id}'`;
  q(A, old(`title='제주',date='${day(3)}',start_min=840,end_min=1440,all_day=false,repeat_days=null`)); assert.equal(psql(`select period_end_min from events where id='${id}'`), String(3 * 1440 + 1080));
  bad(A, old("start_min=600,end_min=720"), /events_period_check/); bad(A, old("repeat_days='{1}'"), /events_period_check/); bad(A, old("start_min=0,all_day=true"), /events_period_check/);
  q(A, old(`date='${day(4)}'`)); assert.equal(starts(r, A)[2] !== "" && starts(r, A)[4] === "" , true);
  const ob = JSON.parse(q(A, `select room_busy('${r}')`))[0]; assert.ok(ob.events.every((e: EventRow) => e.end_min <= 1440 && !("period_end_min" in e) && !("title" in e) && !("memo" in e))); q(A, `delete from events where id='${id}'`);
});
test("P9 게스트 화면·제약·권한·친구 공개 범위", () => {
  const id = add(A, 3, 6, { start: 840, end: 1080 }, { title: "비밀 여행" }); psql(`update rooms set allow_guests=true where id='${r}'`);
  const g = psql(`begin; set local role service_role; select guest_access('${code(r)}','join',null,'손님',null); commit`); assert.ok(!g.includes("비밀")); assert.equal(JSON.parse(g).busy[0].events.filter((e: EventRow) => e.id === id).length, 4);
  for (const x of ["period_end_min=1441", "period_end_min=600000", "period_end_min=1500,start_min=600", "kind='meeting'"]) bad(A, `update events set ${x} where id='${id}'`, /check/);
  assert.equal(q(B, `select count(*) from events where id='${id}'`), "0"); assert.equal(q(B, `with x as (update events set period_end_min=null where id='${id}' returning 1) select count(*) from x`), "0");
  bad(A, `select * from _period_days((select e from events e where id='${id}'),'${day(1)}','${day(9)}')`, /permission denied/);
  psql(`insert into friendships(requester,addressee,status) values('${A}','${B}','accepted')`);
  const cal = (v: string) => { psql(`update user_settings set visibility='${v}' where user_id='${A}'`); return JSON.parse(q(B, `select friend_calendar('${A}')`)); };
  assert.equal(cal("private").events.length, 0); const b = cal("busy").events.find((e: EventRow) => e.id === id); assert.equal(b.title, null); assert.ok(!("memo" in b)); assert.equal(span(b, day(5)), "0,24,3,4"); assert.equal(cal("title").events.find((e: EventRow) => e.id === id).title, "비밀 여행");
  bad(C, `select friend_calendar('${A}')`, /not a friend/); q(A, `delete from events where id='${id}'`);
});
test("P10 기록: 끝난 뒤 1회, 진행 중에는 없음, 연장·단축·이동에도 후기 유지, 플레이타임 자동 합산 안 함", () => {
  const cat = q(D, `insert into categories(user_id,name,color) values('${D}','TRPG','red') returning id`);
  q(D, `insert into record_collections(user_id,name) values('${D}','TRPG')`); const col = q(D, `select id from record_collections where name='TRPG'`);
  q(D, `insert into record_collection_links(user_id,collection_id,category_id) values('${D}','${col}','${cat}')`); psql(`update user_settings set records_enabled=true where user_id='${D}'`);
  const sync = () => q(D, "select records_sync(true)"), plays = () => JSON.parse(q(D, "select coalesce(json_agg(p order by date),'[]') from record_plays p"));
  const id = add(D, -2, 2, { start: 840, end: 1080 }, { cat }); sync(); assert.equal(plays().length, 0, "진행 중");
  const e = JSON.parse(q(D, `select to_json(e) from events e where id='${id}'`)); const up = upcomingFrom({ links: [{ category_id: cat, collection_id: col }], collections: [] } as never, [e], []); assert.equal(up.length, 1); assert.equal(up[0].ongoing, true);
  upd(D, id, -5, -3, { start: 840, end: 1080 }); sync(); sync(); let p = plays(); assert.equal(p.length, 1); assert.equal(playMinutes(p[0]), 0); assert.equal(p[0].date, day(-5));
  q(D, `update record_plays set review='최고', play_minutes=720, status='confirmed'`);
  upd(D, id, -5, 1, { start: 840, end: 1080 }); sync(); p = plays(); assert.deepEqual([p.length, p[0].review, p[0].source_gone], [1, "최고", false], "다시 진행 중이 돼도 후기 유지");
  upd(D, id, -5, -2, { start: 840, end: 1080 }); sync(); p = plays(); assert.deepEqual([p.length, p[0].review, playMinutes(p[0])], [1, "최고", 720]);
  upd(D, id, -7, -4, { start: 840, end: 1080 }); q(D, `select records_move_occurrence((select series_id from events where id='${id}'),'${day(-5)}','${day(-7)}')`); sync(); p = plays(); assert.deepEqual([p.length, p[0].review, p[0].date], [1, "최고", day(-7)]);
  assert.equal(q(D, "select count(*) from record_works"), "1"); q(D, `delete from events where id='${id}'`); sync(); assert.equal(plays()[0].source_gone, true, "지우면 기존 규칙대로");
});
test("P11 되돌리기 SQL: 칸·데이터는 남고 이전 함수로", () => {
  const id = add(A, 3, 6, null, { blocks: true }); file("rollback/0038.sql"); assert.equal(psql(`select period_end_min from events where id='${id}'`), "5760"); assert.equal(starts(r, A)[2], "", "첫날만 계산"); assert.notEqual(starts(r, A)[4], "");
});
