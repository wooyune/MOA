// 0041: 루틴 = 평소 플레이 가능 시간. 실행은 supabase/tests/run-local.sh
import assert from "node:assert/strict";
import { test } from "node:test";
import { A, B, day, dw, file, home, load, mk, psql, q, routine, starts } from "./helpers";

file("migrations/0037_avail_days.sql", "migrations/0038_period_events.sql", "migrations/0039_room_response.sql");
for (const u of [A, B]) psql(`insert into auth.users(id,email,aud,role) values('${u}','${u}@example.test','authenticated','authenticated')`);
const active = (s: number, e: number, days = [0, 1, 2, 3, 4, 5, 6]) => ({ days, start: s * 60, end: e * 60, active: true });
const save = (u: string, rules: object[], col = "routine") => q(u, `update user_settings set ${col}='${JSON.stringify(rules)}'::jsonb where user_id='${u}'`);
const long = (r: string, min: number) => psql(`update rooms set playtime_min=${min} where id='${r}'`);

test("예전 루틴: 적용 전후로 저장된 응답, 다시 계산한 응답, 새 방이 모두 같음", () => {
  psql(`update user_settings set routine=${routine(840, 1320)} where user_id='${A}'`);
  const r = mk(A, "예전", ",'online'"), base = starts(r, A);
  const all = () => psql("select concat((select md5(string_agg(a::text,'' order by id)) from availability a),(select md5(string_agg(s::text,'' order by user_id)) from user_settings s))");
  const h = all();
  file("migrations/0041_routine_active.sql");
  assert.equal(all(), h); assert.deepEqual(starts(r, A), base);
  psql(`select _sync_home('${A}')`); assert.deepEqual(starts(r, A), base);
  assert.deepEqual(starts(mk(A, "예전2", ",'online'"), A), base);
});
test("14~22시에 8시간 모임이면 14시 시작만, 9시간이면 없음", () => {
  save(B, [active(14, 22)]); const r = mk(B, "여덟", ",'online'"); long(r, 480);
  assert.deepEqual([...new Set(starts(r, B))], ["14"]);
  long(r, 540); assert.deepEqual([...new Set(starts(r, B))], [""]);
  long(r, 240); assert.equal(starts(r, B)[3], "14,14.5,15,15.5,16,16.5,17,17.5,18");
});
test("다시 저장하면 따라가는 응답만 새 뜻으로, 오프라인은 따로", () => {
  const r = mk(A, "연결", ",'online'"), un = mk(A, "보호", ",'online'"), base = starts(un, A);
  psql(`update room_members set linked_at=null where room_id='${un}'`);
  save(A, [active(14, 22)]);
  assert.equal(starts(r, A)[2], "14,14.5,15,15.5,16,16.5,17,17.5,18"); assert.deepEqual(starts(un, A), base, "연결 안 된 응답은 그대로");
  psql(`update user_settings set routine_offline=${routine(720, 780)} where user_id='${A}'`);
  assert.equal(starts(mk(A, "오프", ",'offline'"), A)[2], "12,12.5,13", "오프라인 예전 값은 예전 계산");
});
test("하루 종일은 언제 시작해도 되고, 자정을 넘기는 시간도 끝까지만", () => {
  save(B, [active(0, 24)]); const r = mk(B, "종일", ",'online'"); assert.ok(starts(r, B)[2].startsWith("0,0.5") && starts(r, B)[2].endsWith("23.5"));
  save(B, [active(21, 25)]); assert.deepEqual([...new Set(starts(r, B))], ["21"]);
});
test("24시에 끝나는 날은 다음 날이 0시부터라도 저장된 끝이 늘지 않음", () => {
  save(B, [active(19, 24, [dw(3)]), active(0, 24, [dw(4)])]); const r = mk(B, "이어짐", ",'online'");
  const row = () => load(r, B).avail.filter((a) => a.date === day(3)).map((a) => [a.start_min, a.end_min]);
  for (let i = 0; i < 2; i++) { psql(`select _sync_home('${B}')`); assert.deepEqual(row(), [[1140, 1440]]); }
  home(B, [4], "online", "time", 600, 900); assert.deepEqual(row(), [[1140, 1440]]); assert.equal(starts(r, B)[2], "19,19.5,20");
});
test("되돌리기: 함수가 이전으로, 저장된 값은 그대로", () => {
  const h = () => psql("select md5(string_agg(s::text,'' order by user_id)) from user_settings s"), x = h();
  file("rollback/0041.sql"); assert.equal(h(), x);
  assert.equal(psql("select prosrc like '%active%' from pg_proc where proname='_home_day'"), "f");
});
