-- 로컬 테스트 전용. 통계 표에 적기가 늘 실패해도 서비스는 그대로인지 (0046). 끝에 rollback
begin;
create temp table who(name text primary key, id uuid default gen_random_uuid());
insert into who(name) values ('a'),('b'),('c');
insert into auth.users(id,email,aud,role) select id, name||'@safe.test','authenticated','authenticated' from who;
update public.profiles p set nickname='안전'||w.name, tag='0001' from who w where w.id=p.id;
update public.user_settings set terms_version=3 where user_id in (select id from who);
insert into public.friendships(requester,addressee,status) select (select id from who where name='a'), id, 'accepted' from who where name='c';
update public.feature_flags set level=2 where key='stats';
create function pg_temp.act(p text) returns uuid language sql as $$
  select (set_config('request.jwt.claims', (select json_build_object('sub', id, 'role','authenticated')::text from who where name=p), true)::jsonb->>'sub')::uuid $$;
create function pg_temp.play() returns text language plpgsql as $$
declare a uuid := pg_temp.act('a'); b uuid; c uuid; r uuid; code text; g jsonb; out text;
begin
  r := public.create_room('방','작품',60,public.kst_today(),public.kst_today()+7,null,6);
  select invite_code into code from public.rooms where id=r;
  perform public.manage_guests(r,true); perform public.set_room_mode(r,'online');
  b := pg_temp.act('b'); out := public.join_by_code(code)->>'status';
  c := pg_temp.act('c');
  a := pg_temp.act('a'); out := out||public.invite_friends(r, array[c]);
  g := public.guest_access(code,'join',null,'손님',null);
  g := public.guest_access(code,'save',g->>'session',null,jsonb_build_array(jsonb_build_object('date',public.kst_today(),'start_min',600,'end_min',900)))||jsonb_build_object('session',g->>'session');
  perform public.confirm_room(r, public.kst_today()+1, 1140, false, true);
  out := out||(select '|'||meet_mode||confirmed_date||(select count(*) from public.room_members where room_id=r)||(select count(*) from public.room_guests where room_id=r and submitted_at is not null) from public.rooms where id=r);
  perform public.guest_access(code,'leave',g->>'session',null,null);
  perform public.delete_room(r);
  return out||(select count(*) from public.rooms where id=r)||(select count(*) from public.deleted_rooms where invite_code=code);
end $$;

do $$
declare want text; t text;
begin
  want := pg_temp.play();
  assert (select count(*) from public.stat_rooms)=1 and (select count(*) from public.stat_guests)=1 and (select count(*) from public.stat_members)=3, '통계가 적히는 상태에서 비교';
  delete from public.stat_rooms; delete from public.stat_members; delete from public.stat_guests;
  -- 1. 줄이 늘 거절됨
  foreach t in array array['stat_days','stat_rooms','stat_members','stat_guests'] loop execute format('alter table public.%I add constraint broken check (false) not valid', t); end loop;
  assert pg_temp.play()=want;
  assert not exists(select 1 from public.stat_rooms) and not exists(select 1 from public.stat_members) and not exists(select 1 from public.stat_guests);
  -- 2. 켜졌는지 묻는 것부터 실패
  alter function public._stats_on(uuid) rename to _stats_gone;
  assert pg_temp.play()=want;
  -- 3. 탈퇴
  perform pg_temp.act('a'); perform public.create_room('방','작품',60,public.kst_today(),public.kst_today()+7,null,6);
  perform public.withdraw();
  assert not exists(select 1 from auth.users where id=(select id from who where name='a'));
end $$;
rollback;
