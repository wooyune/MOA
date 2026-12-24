-- 로컬 테스트 전용. 이용 통계(0046)의 밤 합계: 손으로 만든 회원·방으로 분자와 분모를 비교. 끝에 rollback
begin;
create temp table who(name text primary key, id uuid default gen_random_uuid());
insert into who(name) values ('a'),('b'),('c'),('d'),('e'),('owner'),('tester'),('half');
insert into auth.users(id,email,aud,role) select id, name||'@daily.test','authenticated','authenticated' from who;
update public.profiles p set nickname='합계'||w.name, tag='0001', created_at='2020-01-01' from who w where w.id=p.id and w.name<>'half';
insert into public.app_admins(user_id,role) select id,'owner' from who where name='owner';
insert into public.feature_testers(user_id) select id from who where name='tester';
create function pg_temp.u(p text) returns uuid language sql as $$ select id from who where name=p $$;
/* 오늘에서 n일 전 h시 (한국) */
create function pg_temp.at(n int, h interval default '12:00') returns timestamptz language sql as $$ select ((public.kst_today()-n)::timestamp + h) at time zone 'Asia/Seoul' $$;
create function pg_temp.v(m text, n int default 1) returns text language sql as $$ select num||coalesce('/'||den,'') from public.stat_daily where metric=m and day=public.kst_today()-n $$;
create function pg_temp.visit(p text, n int, wide boolean default false) returns void language sql as $$
  insert into public.stat_days(user_id,day,mobile,pc) values (pg_temp.u(p), public.kst_today()-n, not wide, wide) on conflict (user_id,day) do update set pc=stat_days.pc or excluded.pc, mobile=stat_days.mobile or excluded.mobile $$;

do $$
declare n int; h text;
begin
  -- 1. 꺼져 있거나 켠 지 하루가 안 됐으면 없음
  perform public.ops_nightly(); assert not exists(select 1 from public.stat_daily);
  update public.feature_flags set level=2, first_on_at=now(), changed_at=pg_temp.at(1,'09:00') where key='stats';
  update public.user_settings set terms_version=3, terms_agreed_at=pg_temp.at(60) where user_id=pg_temp.u('a');
  perform public.ops_nightly(); assert not exists(select 1 from public.stat_daily), '켠 날은 하루치가 아님';
  update public.feature_flags set changed_at=pg_temp.at(1,'00:00') where key='stats';
  perform public.ops_nightly(); assert not exists(select 1 from public.stat_daily);
  -- 켜 두었어도 새 처리방침에 동의한 회원이 없던 날은 0명이 아니라 없음
  update public.feature_flags set changed_at=pg_temp.at(2,'12:00') where key='stats';
  update public.user_settings set terms_agreed_at=pg_temp.at(1,'08:00') where user_id=pg_temp.u('a');
  perform public.ops_nightly(); assert not exists(select 1 from public.stat_daily);
  update public.user_settings set terms_agreed_at=pg_temp.at(60) where user_id=pg_temp.u('a');

  -- 2. 첫날: DAU만
  perform pg_temp.visit('a',1); perform pg_temp.visit('b',1,true); perform pg_temp.visit('owner',1); perform pg_temp.visit('tester',1); perform pg_temp.visit('c',0);
  perform public.ops_nightly();
  assert pg_temp.v('dau')='2', '운영자·테스트 사용자·오늘은 빠짐: '||pg_temp.v('dau');
  assert (select count(*)=1 from public.stat_daily), '하루로 7일치를 만들지 않음';

  -- 3. 밤 작업이 며칠 빠졌으면 채움. 이미 적은 값은 그대로
  update public.stat_daily set num=99;
  update public.feature_flags set changed_at=pg_temp.at(7,'12:00') where key='stats';
  perform pg_temp.visit('c',6,true); perform pg_temp.visit('a',3,true); perform pg_temp.visit('d',7);
  perform public.ops_nightly();
  assert (select count(*)=6 from public.stat_daily where metric='dau') and pg_temp.v('dau')='99' and pg_temp.v('dau',3)='1' and pg_temp.v('dau',2)='0' and pg_temp.v('dau',7) is null;
  assert pg_temp.v('wau') is null, '6일뿐';
  update public.feature_flags set changed_at=pg_temp.at(8,'12:00') where key='stats';
  perform public.ops_nightly();
  assert pg_temp.v('wau')='4' and pg_temp.v('wau',2) is null and pg_temp.v('mau') is null, pg_temp.v('wau');

  -- 4. 7일 재사용: 한국 날짜로 어제에서 7일 전 가입. 1~7일 뒤
  delete from public.stat_daily; delete from public.stat_days;
  update public.profiles set created_at=pg_temp.at(8,'00:00:01') where id=pg_temp.u('a');
  update public.profiles set created_at=pg_temp.at(8,'23:59:59') where id=pg_temp.u('b');
  update public.profiles set created_at=pg_temp.at(9,'23:59:59') where id=pg_temp.u('c');
  update public.profiles set created_at=pg_temp.at(7,'00:00:01') where id=pg_temp.u('d');
  update public.profiles set created_at=pg_temp.at(8) where id in (pg_temp.u('tester'),pg_temp.u('half'));
  perform pg_temp.visit('a',7); perform pg_temp.visit('b',8); perform pg_temp.visit('c',2); perform pg_temp.visit('d',2); perform pg_temp.visit('tester',2);
  update public.feature_flags set changed_at=pg_temp.at(9,'12:00') where key='stats';
  perform public.ops_nightly();
  assert pg_temp.v('d7')='1/2', '가입한 날 방문은 세지 않음, 가입을 안 마친 사람도 빠짐: '||pg_temp.v('d7');

  -- 5. 30일치가 모두 있을 때
  delete from public.stat_daily; delete from public.stat_days;
  update public.feature_flags set changed_at=pg_temp.at(70,'12:00') where key='stats';
  update public.profiles set created_at=pg_temp.at(31) where id in (pg_temp.u('a'),pg_temp.u('b'),pg_temp.u('c'));
  update public.profiles set created_at='2020-01-01' where id in (pg_temp.u('d'),pg_temp.u('tester'));
  perform pg_temp.visit('a',7); perform pg_temp.visit('b',8); perform pg_temp.visit('c',1,true); -- 24일 뒤 · 23일 뒤 · 30일 뒤
  perform pg_temp.visit('a',30,true); perform pg_temp.visit('d',31); perform pg_temp.visit('e',30);
  insert into public.stat_rooms(room_id,created_at,first_confirmed_at,deleted_at,test) values
    (gen_random_uuid(),pg_temp.at(15),pg_temp.at(1),null,false), (gen_random_uuid(),pg_temp.at(15),pg_temp.at(1,'12:00:01'),null,false),
    (gen_random_uuid(),pg_temp.at(15,'23:59'),pg_temp.at(14),pg_temp.at(13),false), (gen_random_uuid(),pg_temp.at(15,'00:01'),null,pg_temp.at(14),false),
    (gen_random_uuid(),pg_temp.at(15),pg_temp.at(14),null,true), (gen_random_uuid(),pg_temp.at(16,'23:59'),pg_temp.at(16,'23:59'),null,false), (gen_random_uuid(),pg_temp.at(14,'00:01'),pg_temp.at(14,'00:01'),null,false);
  insert into public.stat_members(user_id,first_room_at,second_room_at,first_join_at,old_room,old_join) values
    (pg_temp.u('a'),pg_temp.at(31),pg_temp.at(1),pg_temp.at(31,'11:00'),false,false),   -- 두 번째 방 30일째, 참여 뒤 개설
    (pg_temp.u('b'),pg_temp.at(31),pg_temp.at(1,'12:00:01'),pg_temp.at(31,'13:00'),false,false), -- 30일 조금 넘음, 개설 뒤 참여
    (pg_temp.u('c'),pg_temp.at(31),pg_temp.at(30),pg_temp.at(31,'11:00'),true,false),   -- 켜기 전에 이미 만듦
    (pg_temp.u('d'),null,null,pg_temp.at(31),false,false),                               -- 참여만
    (pg_temp.u('e'),pg_temp.at(20),null,pg_temp.at(31),false,true),                      -- 켜기 전에 이미 참여
    (pg_temp.u('tester'),pg_temp.at(31),pg_temp.at(30),pg_temp.at(31,'11:00'),false,false);
  insert into public.stat_guests(guest_id,joined_at,converted,test) values
    (gen_random_uuid(),pg_temp.at(31),true,false),(gen_random_uuid(),pg_temp.at(31),false,false),(gen_random_uuid(),pg_temp.at(31),false,false),(gen_random_uuid(),pg_temp.at(31),true,true),(gen_random_uuid(),pg_temp.at(30),true,false);
  -- 비율은 그 사이 모든 날이 있어야 함: 31일 전 하루가 비면 30일짜리 비율이 없음
  insert into public.stat_daily(day,metric,num) select public.kst_today()-g,'dau',0 from generate_series(2,30) g;
  assert not public._stats_covered(public.kst_today()-31, public.kst_today()-2) and public._stats_covered(public.kst_today()-30, public.kst_today()-2);
  perform public.ops_nightly();
  assert pg_temp.v('mau')='4' and pg_temp.v('dev_mobile')='2/4' and pg_temp.v('dev_pc')='1/4' and pg_temp.v('dev_both')='1/4',
    concat_ws(' ',pg_temp.v('mau'),pg_temp.v('dev_mobile'),pg_temp.v('dev_pc'),pg_temp.v('dev_both'));
  assert pg_temp.v('d30')='2/3', '24일 뒤와 30일 뒤만: '||pg_temp.v('d30');
  assert pg_temp.v('confirm14')='2/4', pg_temp.v('confirm14');
  assert pg_temp.v('second30') is null and pg_temp.v('invite_host30') is null and pg_temp.v('guest_signup30') is null, '빠진 날이 있으면 0이 아니라 없음';
  insert into public.stat_daily(day,metric,num) values (public.kst_today()-31,'dau',0);
  perform public.ops_nightly();
  assert pg_temp.v('second30')='1/2', pg_temp.v('second30');
  assert pg_temp.v('invite_host30')='1/2', pg_temp.v('invite_host30');
  assert pg_temp.v('guest_signup30')='1/3', pg_temp.v('guest_signup30');
  -- 두 번 돌려도, 회원이 탈퇴해도, 꺼도 이미 적은 합계는 그대로
  select count(*), md5(string_agg(s::text,'|' order by day,metric)) into n, h from public.stat_daily s;
  delete from auth.users where id=pg_temp.u('a');
  update public.feature_flags set level=0, changed_at=now() where key='stats';
  perform public.ops_nightly();
  assert (select count(*)=n and md5(string_agg(s::text,'|' order by day,metric))=h from public.stat_daily s);
  -- 분모가 없으면 0/0 (자료는 있고 해당하는 사람이 없음)
  assert pg_temp.v('confirm14',5)='0/0';

  -- 6. 오래된 줄 지우기. 꺼져 있어도 하고, 한 부분이 실패해도 나머지는 함
  delete from public.stat_days; delete from public.stat_rooms; delete from public.stat_guests;
  perform pg_temp.visit('b',91); perform pg_temp.visit('b',90);
  insert into public.stat_rooms(room_id,created_at,test) values (gen_random_uuid(),now()-interval '13 months 1 day',false),(gen_random_uuid(),now()-interval '12 months 29 days',false);
  insert into public.stat_guests(guest_id,joined_at,test) values (gen_random_uuid(),now()-interval '13 months 1 day',false),(gen_random_uuid(),now()-interval '12 months 29 days',false);
  insert into public.stat_daily(day,metric,num) values ('2020-01-01','dau',5);
  insert into public.admin_log(at,action) values (now()-interval '366 days','old');
  alter table public.feedback rename to feedback_gone;
  perform public.ops_nightly();
  alter table public.feedback_gone rename to feedback;
  assert (select array_agg(day)=array[public.kst_today()-90] from public.stat_days) and (select count(*)=1 from public.stat_rooms) and (select count(*)=1 from public.stat_guests);
  assert exists(select 1 from public.stat_daily where day='2020-01-01') and not exists(select 1 from public.admin_log where action='old');
  assert exists(select 1 from public.stat_members where user_id=pg_temp.u('b')), '첫 시각은 탈퇴할 때까지';
end $$;

-- 7. 되돌리기: 기존 표와 앞 번호 기능은 그대로
create temp table before as select md5(string_agg(x,'|' order by x)) h from (select p::text x from public.profiles p union all select s::text from public.user_settings s union all select f::text from public.feature_flags f where key<>'stats') q;
\ir ../rollback/0046.sql
do $$ begin
  assert not exists(select 1 from pg_class where relname like 'stat\_%' and relnamespace='public'::regnamespace) and not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and (proname like '\_stats%' or proname in ('track_day','stats_guest_signup')));
  assert not exists(select 1 from pg_trigger where tgname like 'stats\_%');
  insert into public.admin_log(at,action) values (now()-interval '366 days','old'); perform public.ops_nightly();
  assert not exists(select 1 from public.admin_log where action='old') and not has_function_privilege('authenticated','public.ops_nightly()','execute');
  assert (select h from before)=(select md5(string_agg(x,'|' order by x)) from (select p::text x from public.profiles p union all select s::text from public.user_settings s union all select f::text from public.feature_flags f) q);
end $$;
rollback;
