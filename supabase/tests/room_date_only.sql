-- 로컬 DB에서 0036 이후 실행. 날짜만 맞추는 방: 만들기·전환 권한·확정 일정·알림·기록. 끝에 rollback.
begin;
insert into auth.users (id,email,aud,role) values
 ('a0360000-0000-0000-0000-000000000001','host36@example.test','authenticated','authenticated'),
 ('a0360000-0000-0000-0000-000000000002','member36@example.test','authenticated','authenticated');
do $$
declare
  a uuid := 'a0360000-0000-0000-0000-000000000001'; b uuid := 'a0360000-0000-0000-0000-000000000002';
  d date := public.kst_today()+1; rid uuid; old uuid; r public.rooms; e public.events; code text; n int;
  slots jsonb := jsonb_build_array(jsonb_build_object('date',d,'start_min',0,'end_min',1440));
begin
  assert not has_function_privilege('anon','public.set_room_time(uuid,boolean,int,int,int)','execute');
  assert not has_function_privilege('anon','public.create_room(text,text,int,date,date,int,int,int,int,boolean,text)','execute');
  perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);

  -- 예전 앱처럼 인자 없이 부르면 시간 포함
  old := public.create_room('옛방','옛방',120,d,d+3,null,2);
  assert (select use_time from public.rooms where id=old);

  rid := public.create_room('작품','작품',240,d,d+3,null,2,1140,1440,false);
  select * into r from public.rooms where id=rid;
  assert not r.use_time and r.playtime_min=240 and r.pref_start=1140;
  select invite_code into code from public.rooms where id=rid;
  assert (public.invite_preview(code)->>'use_time')='false';
  perform public.submit_room_times(rid,slots);

  perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true);
  perform public.join_by_code(code);
  perform public.submit_room_times(rid,slots);
  begin
    perform public.set_room_time(rid,true);
    raise exception '멤버가 바꿈';
  exception when raise_exception then if sqlerrm not like '방장만%' then raise; end if; end;

  -- 방장은 켜고 끌 수 있고 멤버 시간은 그대로
  perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
  perform public.set_room_time(rid,true);
  select * into r from public.rooms where id=rid;
  assert r.use_time and r.playtime_min=240 and r.pref_start=1140;
  perform public.set_room_time(rid,true,360,null,null);
  select * into r from public.rooms where id=rid;
  assert r.playtime_min=360 and r.pref_start is null;
  assert (select count(*) from public.availability where room_id=rid)=2;
  perform public.set_room_time(rid,false);

  -- 확정: 시간 없는 일정, 시작 시각은 무시
  perform public.confirm_room(rid,d,600);
  select * into e from public.events where meeting_room_id=rid and user_id=b;
  assert e.all_day and e.blocks_day and e.start_min=0 and e.end_min=1440;
  assert (select data->>'date_only' from public.notifications where room_id=rid and user_id=b and type='confirmed')='true';
  assert not (select data ? 'start' from public.notifications where room_id=rid and user_id=b and type='confirmed');
  begin
    perform public.set_room_time(rid,true);
    raise exception '확정 뒤 바꿈';
  exception when raise_exception then if sqlerrm not like '방장만%' then raise; end if; end;

  -- 시간 포함 방 확정은 그대로 (모두 응답해야 확정됨)
  perform public.submit_room_times(old,slots);
  select invite_code into code from public.rooms where id=old;
  perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true);
  perform public.join_by_code(code); perform public.submit_room_times(old,slots);
  perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
  perform public.confirm_room(old,d+1,1200);
  select * into e from public.events where meeting_room_id=old and user_id=a;
  assert not e.all_day and e.start_min=1200 and e.end_min=1320;

  -- 전날 밤에는 알리지 않음, 당일 9~12시 사이에만 (now()는 못 바꾸니 지금 시각에 맞춰 확인)
  update public.rooms set confirmed_date=public.kst_today() where id=rid;
  perform public.run_jobs();
  select count(*) into n from public.notifications where room_id=rid and type='reminder';
  if extract(hour from now() at time zone 'Asia/Seoul') between 9 and 11 then assert n=2; else assert n=0; end if;
  assert (select ended_at from public.rooms where id=rid) is null;
  update public.rooms set confirmed_date=public.kst_today()-2 where id=rid;
  perform public.run_jobs();
  assert (select ended_at from public.rooms where id=rid) is not null;
end $$;
rollback;
