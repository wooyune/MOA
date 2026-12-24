-- 로컬 테스트 전용. 운영자 통계 읽기(0047): 권한 · 겹치지 않게 세기 · 자료 없음은 null · 이름이 새지 않음. 끝에 rollback
begin;
create temp table who(name text primary key, id uuid default gen_random_uuid(), aal text default 'aal2');
insert into who(name) values ('owner'),('viewer'),('a'),('b'),('tester');
insert into auth.users(id,email,aud,role) select id, name||'@read.test','authenticated','authenticated' from who;
update public.profiles p set nickname='읽기'||w.name, tag='0001', created_at='2020-01-01' from who w where w.id=p.id;
insert into public.app_admins(user_id,role) select id,name from who where name in ('owner','viewer');
insert into public.feature_testers(user_id) select id from who where name='tester';
create function pg_temp.u(p text) returns uuid language sql as $$ select id from who where name=p $$;
create function pg_temp.at(n int, h interval default '12:00') returns timestamptz language sql as $$ select ((public.kst_today()-n)::timestamp + h) at time zone 'Asia/Seoul' $$;
create function pg_temp.act(p text) returns void language sql as $$ select set_config('request.jwt.claims', (select json_build_object('sub',id,'role','authenticated','aal',aal)::text from who where name=p), true) $$;
create function pg_temp.st(d int default 30) returns jsonb language sql as $$ select public.admin_stats(d) $$;
create function pg_temp.room(p text, n int, m text) returns uuid language plpgsql as $$
declare r uuid;
begin
  insert into public.rooms(name,game,playtime_min,range_start,range_end,host_id,created_at,meet_mode) values ('비밀방','비밀작품',60,public.kst_today(),public.kst_today(),pg_temp.u(p),pg_temp.at(n),m) returning id into r;
  return r;
end $$;

do $$
declare s jsonb; r uuid; d int; base jsonb;
begin
  -- 1. 권한과 기간 값
  perform pg_temp.act('a');
  begin perform pg_temp.st(); raise exception 'allowed'; exception when insufficient_privilege then null; end;
  perform pg_temp.act('viewer');
  foreach d in array array[0,1,31,365,-7,null] loop
    begin perform pg_temp.st(d); raise exception 'allowed %', d; exception when invalid_parameter_value then null; end;
  end loop;

  -- 2. 모으기 전: 새로 모으는 값은 모두 null, 기존 DB 값은 셈
  perform pg_temp.room('a',5,'online'); perform pg_temp.room('a',29,null); perform pg_temp.room('b',30,'offline'); perform pg_temp.room('tester',5,'online'); perform pg_temp.room('owner',5,'online');
  update public.profiles set created_at=pg_temp.at(29,'00:00') where id=pg_temp.u('a');
  update public.profiles set created_at=pg_temp.at(30,'23:59:59') where id=pg_temp.u('b');
  s := pg_temp.st();
  assert (select bool_and(value='null') and count(*)=6 from jsonb_each(s->'rates')), s->>'rates';
  assert s->'since'='null' and s->'until'='null' and s->'devices'='null' and s->'confirmDays'='null' and s->'guests'='null' and s->'rooms'->'confirmed'='null' and s->'rooms'->'deleted'='null'
    and s->'active'->'today'='null' and s->'active'->'wau'='null' and s->'active'->'mau'='null';
  assert jsonb_array_length(s->'active'->'days')=30 and (select bool_and(x->'n'='null') from jsonb_array_elements(s->'active'->'days') x)
    and s->'active'->'days'->0->>'day'=(public.kst_today()-30)::text and s->'active'->'days'->29->>'day'=(public.kst_today()-1)::text;
  assert s->'members'='{"total":2,"joined":1}', s->>'members';
  assert s->'rooms' @> '{"created":2,"online":1,"offline":0,"unset":1}', s->>'rooms';
  assert pg_temp.st(90)->'rooms' @> '{"created":3,"online":1,"offline":1,"unset":1}' and pg_temp.st(7)->'rooms' @> '{"created":1}' and jsonb_array_length(pg_temp.st(90)->'active'->'days')=90;

  -- 3. 모은 뒤: 남은 방과 지워진 방을 한 번씩만
  update public.feature_flags set level=2, first_on_at=now(), changed_at=pg_temp.at(40) where key='stats';
  update public.user_settings set terms_version=3, terms_agreed_at=pg_temp.at(40) where user_id in (pg_temp.u('a'),pg_temp.u('b'),pg_temp.u('tester'));
  r := pg_temp.room('a',3,'offline');
  assert (select count(*)=1 from public.stat_rooms), 'stat_rooms';
  insert into public.stat_daily(day,metric,num) select public.kst_today()-g,'dau',g from generate_series(1,20) g;
  s := pg_temp.st(); assert s->'rooms' @> '{"created":3,"offline":1,"confirmed":0,"deleted":0}', s->>'rooms';
  update public.rooms set meet_mode='online' where id=r; -- 방식은 방의 지금 값
  delete from public.rooms where id=r;
  s := pg_temp.st(); assert s->'rooms' @> '{"created":3,"online":2,"offline":0,"unset":1,"deleted":1}', s->>'rooms';
  -- 테스트 사용자가 만든 방은 넘겨받은 사람이 있어도, 지워져도 빠짐
  update public.feature_flags set level=1 where key='stats'; r := pg_temp.room('tester',3,'online'); update public.feature_flags set level=2, changed_at=pg_temp.at(40) where key='stats';
  update public.rooms set host_id=pg_temp.u('a') where id=r; assert pg_temp.st()->'rooms' @> '{"created":3}';
  delete from public.rooms where id=r; assert pg_temp.st()->'rooms' @> '{"created":3,"deleted":1}';

  -- 4. 활성 · 기기 · 비율 · 중앙값
  perform pg_temp.act('a'); perform public.track_day(false); perform pg_temp.act('tester'); perform public.track_day(false); perform pg_temp.act('viewer');
  delete from public.stat_daily where day=public.kst_today()-4;
  insert into public.stat_daily(day,metric,num,den) values
    (public.kst_today()-1,'wau',7,null),(public.kst_today()-1,'mau',9,null),(public.kst_today()-1,'dev_mobile',5,9),(public.kst_today()-1,'dev_pc',1,9),(public.kst_today()-1,'dev_both',3,9),
    (public.kst_today()-1,'d7',2,5),(public.kst_today()-90,'d7',1,4),(public.kst_today()-91,'d7',50,50),(public.kst_today()-1,'second30',0,0),
    (public.kst_today()-1,'confirm14',3,4),(public.kst_today()-2,'confirm14',1,1);
  delete from public.stat_rooms;
  insert into public.stat_rooms(room_id,created_at,first_confirmed_at,test) values
    (gen_random_uuid(),pg_temp.at(15),pg_temp.at(14),false),(gen_random_uuid(),pg_temp.at(15),pg_temp.at(13),false),(gen_random_uuid(),pg_temp.at(16),pg_temp.at(12),false),(gen_random_uuid(),pg_temp.at(15),pg_temp.at(5),false),
    (gen_random_uuid(),pg_temp.at(16),pg_temp.at(1),false),   -- 15일 뒤 확정: 빠짐
    (gen_random_uuid(),pg_temp.at(15),pg_temp.at(15),true),   -- 테스트
    (gen_random_uuid(),pg_temp.at(17),pg_temp.at(17),false);  -- 그날 줄이 없음
  insert into public.stat_guests(guest_id,joined_at,test) values (gen_random_uuid(),pg_temp.at(1),false),(gen_random_uuid(),pg_temp.at(1),true),(gen_random_uuid(),pg_temp.at(30),false);
  s := pg_temp.st();
  assert s->'active' @> '{"today":1,"wau":7,"mau":9}', s->>'active';
  assert s->'active'->'days'->26='{"n":null}'::jsonb||jsonb_build_object('day',public.kst_today()-4) and s->'active'->'days'->27->>'n'='3', '빠진 날은 null';
  assert s->'devices'='{"mobile":5,"pc":1,"both":3}';
  assert s->'rates' @> '{"d7":{"num":3,"den":9},"second30":{"num":0,"den":0},"confirm14":{"num":4,"den":5}}' and s->'rates'->'d30'='null', s->>'rates';
  assert s->'confirmDays'='{"n":4,"median":3.0}', s->>'confirmDays'; -- 1·2·4·10일
  assert s->'guests'='1' and s->>'since'=(public.kst_today()-20)::text and s->>'until'=(public.kst_today()-1)::text;
  -- 밤 정리가 멈춘 지 오래면 지난 값을 지금 값처럼 보이지 않음
  delete from public.stat_daily where day>public.kst_today()-3; s := pg_temp.st();
  assert s->'active'->'wau'='null' and s->'devices'='null' and s->>'until'=(public.kst_today()-3)::text;
  update public.feature_flags set level=0 where key='stats'; assert pg_temp.st()->'active'->'today'='null';

  -- 5. 기록과 확인할 일
  base := pg_temp.st()->'records'; assert base='{"on":0,"has":0,"reviewed":0}';
  update public.user_settings set records_enabled=true where user_id in (pg_temp.u('a'),pg_temp.u('tester'));
  assert pg_temp.st()->'records' @> '{"on":1}';
  assert pg_temp.st()->'todo'='null', '통계만 보는 운영자';
  insert into public.feedback(user_id,kind,screen,body,wide,want_reply,status) values (pg_temp.u('a'),'bug','room','비밀의견1',false,true,'new'),(pg_temp.u('a'),'bug','room','비밀의견2',false,true,'reviewing'),(pg_temp.u('a'),'bug','room','비밀의견3',false,false,'reviewing');
  update public.feature_flags set level=1 where key='news';
  perform pg_temp.act('owner'); s := pg_temp.st();
  assert s->'todo'='{"fresh":1,"waiting":2,"testing":1}', s->>'todo';

  -- 6. 답에 id · 이름 · 제목이 없음
  assert s::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-' and s::text !~ '비밀|읽기|@';
end $$;
\ir ../rollback/0047.sql
do $$ begin assert not exists(select 1 from pg_proc where proname='admin_stats') and to_regclass('public.stat_daily') is not null; end $$;
rollback;
