-- 로컬 테스트 전용. 이용 통계(0046) 수집: 동의한 회원만 · 처음 값 유지 · 게스트 · 탈퇴 · 정해진 칸만. 끝에 rollback
begin;
create temp table who(name text primary key, id uuid default gen_random_uuid());
insert into who(name) values ('a'),('b'),('c'),('old'),('late'),('tester'),('no');
insert into auth.users(id,email,aud,role) select id, name||'@stats.test','authenticated','authenticated' from who;
update public.profiles p set nickname='통계'||w.name, tag='0001' from who w where w.id=p.id;
update public.user_settings s set terms_version=case w.name when 'no' then 2 else 3 end from who w where w.id=s.user_id;
insert into public.friendships(requester,addressee,status) select (select id from who where name='a'), id, 'accepted' from who where name in ('c','no');
create function pg_temp.u(p text) returns uuid language sql as $$ select id from who where name=p $$;
create function pg_temp.act(p text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p), 'role','authenticated')::text, true) $$;
create function pg_temp.room(p text) returns uuid language plpgsql as $$
begin
  perform pg_temp.act(p);
  return public.create_room('비밀방','비밀작품',60,public.kst_today(),public.kst_today()+7,null,6);
end $$;
create function pg_temp.code(p uuid) returns text language sql as $$ select invite_code from public.rooms where id=p $$;
create function pg_temp.rows() returns bigint language sql as $$
  select (select count(*) from public.stat_days)+(select count(*) from public.stat_rooms)+(select count(*) from public.stat_members)+(select count(*) from public.stat_guests) $$;

do $$
declare r0 uuid; r uuid; r2 uuid; r3 uuid; t timestamptz; g jsonb; s text; m public.stat_members;
begin
  -- 0. 정해진 칸만
  assert (select string_agg(table_name||'.'||column_name, ' ' order by table_name, column_name) from information_schema.columns where table_schema='public' and table_name like 'stat\_%')
    = 'stat_daily.day stat_daily.den stat_daily.metric stat_daily.num stat_days.day stat_days.mobile stat_days.pc stat_days.user_id'
    ||' stat_guests.converted stat_guests.guest_id stat_guests.joined_at stat_guests.submitted_at stat_guests.test'
    ||' stat_members.by_link stat_members.first_join_at stat_members.first_room_at stat_members.old_join stat_members.old_room stat_members.second_room_at stat_members.user_id'
    ||' stat_rooms.created_at stat_rooms.deleted_at stat_rooms.first_confirmed_at stat_rooms.mode stat_rooms.room_id stat_rooms.test', '칸이 달라짐';
  assert (select level=0 from public.feature_flags where key='stats'), '꺼진 채로 시작';

  -- 1. 꺼져 있으면 아무것도 안 남음
  r0 := pg_temp.room('old'); perform public.manage_guests(r0, true);
  perform pg_temp.act('b'); perform public.join_by_code(pg_temp.code(r0)); perform public.track_day(false);
  g := public.guest_access(pg_temp.code(r0),'join',null,'손님하나',null);
  assert pg_temp.rows()=0;
  update public.rooms set created_at=created_at-interval '40 days', use_time=use_time where id=r0;
  update public.room_members set joined_at=case user_id when pg_temp.u('old') then joined_at-interval '40 days' else joined_at-interval '39 days' end where room_id=r0;

  update public.feature_flags set level=2 where key='stats';
  -- 2. 예전 처리방침에 머문 회원은 켜져 있어도 안 남음 (그 회원의 방에 온 게스트도)
  r := pg_temp.room('no'); perform public.manage_guests(r, true); perform public.track_day(true);
  perform public.guest_access(pg_temp.code(r),'join',null,'손님둘',null);
  assert pg_temp.rows()=0;
  delete from public.rooms where id=r;

  -- 3. 방문: 하루 한 줄, 모바일과 PC로 오면 둘 다 참
  perform pg_temp.act('a'); perform public.track_day(null); assert pg_temp.rows()=0;
  perform public.track_day(false); perform public.track_day(false);
  assert (select array_agg(array[mobile,pc]) = array[array[true,false]] from public.stat_days);
  perform public.track_day(true);
  assert (select array_agg(array[mobile,pc]) = array[array[true,true]] and bool_and(day=public.kst_today()) from public.stat_days);
  assert not exists(select 1 from public.stat_members), '한 적 없으면 줄을 만들지 않음';

  -- 4. 켜기 전에 이미 한 회원: 앱을 열 때 자기 것만 표시. 그 뒤 옛 방이 없어져도 남음
  perform pg_temp.act('old'); perform public.track_day(true);
  perform pg_temp.act('b'); perform public.track_day(true);
  assert (select old_room and not old_join and first_room_at is null from public.stat_members where user_id=pg_temp.u('old'));
  assert (select old_join and not old_room and first_join_at is null from public.stat_members where user_id=pg_temp.u('b'));
  -- 앱을 열었다는 표시보다 방이 먼저 만들어져도 앎
  insert into public.rooms(name,game,playtime_min,range_start,range_end,host_id,created_at) values ('옛방','옛방',60,public.kst_today(),public.kst_today(),pg_temp.u('late'),now()-interval '50 days') returning id into r2;
  delete from public.stat_rooms where room_id=r2; delete from public.stat_members where user_id=pg_temp.u('late');
  insert into public.room_members(room_id,user_id,joined_at) values (r2,pg_temp.u('late'),now()-interval '50 days');
  perform pg_temp.room('late');
  assert (select old_room and first_room_at is not null from public.stat_members where user_id=pg_temp.u('late'));
  delete from public.rooms where id=r0;
  assert not exists(select 1 from public.stat_rooms where room_id=r0), '옮겨 적지 않음';

  -- 5. 방: 만들기 · 방식 · 처음 확정 · 지우기
  r := pg_temp.room('a');
  select * into m from public.stat_members where user_id=pg_temp.u('a');
  assert m.first_room_at=now() and m.second_room_at is null and not m.old_room and m.first_join_at is null, '만든 사람은 참여로 세지 않음';
  assert (select mode is null and first_confirmed_at is null and deleted_at is null and not test from public.stat_rooms where room_id=r);
  perform public.set_room_mode(r,'offline'); assert (select mode='offline' from public.stat_rooms where room_id=r);
  perform pg_temp.act('c'); perform public.join_by_code(pg_temp.code(r));
  perform pg_temp.act('a'); perform public.confirm_room(r, public.kst_today()+1, 1140, false, true);
  assert (select first_confirmed_at=now() from public.stat_rooms where room_id=r);
  update public.stat_rooms set first_confirmed_at='2020-01-01' where room_id=r;
  update public.rooms set confirmed_date=null, confirmed_start=null, confirmed_at=null where id=r;
  perform public.confirm_room(r, public.kst_today()+2, 1140, false, true);
  assert (select first_confirmed_at='2020-01-01' from public.stat_rooms where room_id=r), '다시 확정해도 처음 값';
  update public.stat_members set first_room_at=now()-interval '3 days' where user_id=pg_temp.u('a');
  r2 := pg_temp.room('a'); perform pg_temp.room('a');
  assert (select first_room_at=now()-interval '3 days' and second_room_at=now() from public.stat_members where user_id=pg_temp.u('a'));

  -- 6. 참여: 링크와 친구 초대, 처음 값 유지, 방장 넘기기는 개설이 아님
  assert (select first_join_at=now() and by_link and not old_join and first_room_at is null from public.stat_members where user_id=pg_temp.u('c'));
  update public.stat_members set first_join_at='2020-01-01' where user_id=pg_temp.u('c');
  perform pg_temp.act('a'); perform public.invite_friends(r2, array[pg_temp.u('c'), pg_temp.u('no')]);
  assert (select first_join_at='2020-01-01' and by_link from public.stat_members where user_id=pg_temp.u('c'));
  assert not exists(select 1 from public.stat_members where user_id=pg_temp.u('no')), '초대받아도 동의 전이면 안 남음';
  perform public.transfer_host(r2, pg_temp.u('c'));
  assert (select first_room_at is null from public.stat_members where user_id=pg_temp.u('c'));
  delete from public.stat_members where user_id=pg_temp.u('c'); delete from public.room_members where user_id=pg_temp.u('c');
  insert into public.room_members(room_id,user_id) values (r, pg_temp.u('c'));
  assert (select by_link is false and first_join_at is not null from public.stat_members where user_id=pg_temp.u('c')), '친구 초대';

  -- 7. 게스트: 참여 · 처음 제출 · 나가도 남음 · 같은 브라우저 가입
  r3 := pg_temp.room('a'); perform public.manage_guests(r3, true); s := pg_temp.code(r3);
  g := public.guest_access(s,'join',null,'손님셋',null);
  assert (select joined_at=now() and submitted_at is null and not converted and not test from public.stat_guests where guest_id=(g->>'me')::uuid);
  perform public.guest_access(s,'save',g->>'session',null,jsonb_build_array(jsonb_build_object('date',public.kst_today(),'start_min',600,'end_min',900)));
  assert (select submitted_at=now() from public.stat_guests where guest_id=(g->>'me')::uuid);
  assert not has_function_privilege('authenticated','public.stats_guest_signup(uuid,text[])','execute') and not has_function_privilege('anon','public.stats_guest_signup(uuid,text[])','execute')
    and has_function_privilege('service_role','public.stats_guest_signup(uuid,text[])','execute');
  perform public.stats_guest_signup(pg_temp.u('c'), null); perform public.stats_guest_signup(null, array[g->>'session']);
  perform public.stats_guest_signup(pg_temp.u('c'), array['없는값', g->>'recovery']);
  perform public.stats_guest_signup(pg_temp.u('no'), array[g->>'session']);
  update public.profiles set created_at=now()-interval '25 hours' where id=pg_temp.u('c');
  perform public.stats_guest_signup(pg_temp.u('c'), array[g->>'session']);
  assert not exists(select 1 from public.stat_guests where converted), '틀린 값 · 동의 전 · 오래된 회원';
  update public.profiles set created_at=now()-interval '23 hours' where id=pg_temp.u('c');
  update public.stat_guests set joined_at=now()-interval '31 days';
  perform public.stats_guest_signup(pg_temp.u('c'), array[g->>'session']);
  assert not exists(select 1 from public.stat_guests where converted), '30일이 지남';
  update public.stat_guests set joined_at=now()-interval '29 days';
  perform public.stats_guest_signup(pg_temp.u('c'), array[g->>'session']);
  assert (select converted from public.stat_guests where guest_id=(g->>'me')::uuid);
  perform public.guest_access(s,'leave',g->>'session',null,null);
  assert (select converted and submitted_at is not null from public.stat_guests where guest_id=(g->>'me')::uuid), '나가도 남음';

  -- 8. 꺼도 이미 적은 방의 뒷일은 적음
  update public.feature_flags set level=0 where key='stats';
  perform public.delete_room(r3);
  assert (select deleted_at=now() from public.stat_rooms where room_id=r3);
  r := pg_temp.room('a'); assert not exists(select 1 from public.stat_rooms where room_id=r);
  -- 끈 사이에 처음 한 일은 다시 켠 뒤에도 "처음"으로 세지 않음
  delete from public.stat_members where user_id=pg_temp.u('a'); update public.feature_flags set level=2 where key='stats';
  perform public.track_day(false);
  assert (select old_room and first_room_at is null from public.stat_members where user_id=pg_temp.u('a'));

  -- 9. 테스트 단계: 테스트 사용자 것만, test로 표시
  update public.feature_flags set level=1 where key='stats';
  insert into public.feature_testers(user_id) values (pg_temp.u('tester'));
  r := pg_temp.room('a'); assert not exists(select 1 from public.stat_rooms where room_id=r);
  r := pg_temp.room('tester'); perform public.manage_guests(r, true);
  g := public.guest_access(pg_temp.code(r),'join',null,'손님넷',null);
  assert (select test from public.stat_rooms where room_id=r) and (select test from public.stat_guests where guest_id=(g->>'me')::uuid);

  -- 10. 탈퇴하면 회원에게 이어진 줄은 바로 사라지고, 방 줄에는 만든 사람이 없음
  perform pg_temp.act('tester'); perform public.track_day(true);
  assert exists(select 1 from public.stat_days where user_id=pg_temp.u('tester')) and exists(select 1 from public.stat_members where user_id=pg_temp.u('tester'));
  perform public.withdraw();
  assert not exists(select 1 from public.stat_days where user_id=pg_temp.u('tester')) and not exists(select 1 from public.stat_members where user_id=pg_temp.u('tester'));
  assert exists(select 1 from public.stat_rooms where room_id=r);

  assert has_function_privilege('authenticated','public.track_day(boolean)','execute') and not has_function_privilege('anon','public.track_day(boolean)','execute');
  perform set_config('request.jwt.claims','{"role":"anon"}',true); perform public.track_day(true);
end $$;
rollback;
