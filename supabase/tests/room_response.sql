-- 로컬 DB에서 0032 이후 실행. 비회원 권한, 최초 응답, 중복 제출, 기존 루틴을 확인한다.
begin;
insert into auth.users (id,email,aud,role) values
 ('a0320000-0000-0000-0000-000000000001','host32@example.test','authenticated','authenticated'),
 ('a0320000-0000-0000-0000-000000000002','member32@example.test','authenticated','authenticated');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0320000-0000-0000-0000-000000000001","role":"authenticated"}';
do $$
declare
  d date := public.kst_today()+1;
  rid uuid;
  code text;
  slots jsonb := jsonb_build_array(jsonb_build_object('date',d,'start_min',1140,'end_min',1380));
begin
  assert not has_function_privilege('anon','public.submit_room_times(uuid,jsonb)','execute');
  rid := public.create_room('작품','작품',120,d,d+1,null,2);
  select invite_code into code from public.rooms where id=rid;
  assert exists(select from public.room_members where room_id=rid and submitted_at is null);
  assert not exists(select from public.availability where room_id=rid);
  begin
    perform public.submit_room_times(rid, '[]');
    raise exception '빈 응답을 허용함';
  exception when raise_exception then
    if sqlerrm <> '가능 시간을 선택해 주세요' then raise; end if;
  end;
  begin
    perform public.submit_room_times(rid, slots || jsonb_build_object('date',d,'start_min',1141,'end_min',1380));
    raise exception '잘못된 범위를 허용함';
  exception when raise_exception then
    if sqlerrm <> '가능 시간 범위를 확인해 주세요' then raise; end if;
  end;
  assert not exists(select from public.availability where room_id=rid);
  perform public.submit_room_times(rid,slots);
  perform public.submit_room_times(rid,slots);
  assert (select count(*)=1 and min(start_min)=1140 from public.availability where room_id=rid);
  assert (select routine is null from public.user_settings where user_id=auth.uid());
  assert not exists(select from public.notifications where room_id=rid and type='all_submitted');
  perform set_config('request.jwt.claims','{"sub":"a0320000-0000-0000-0000-000000000002","role":"authenticated"}',true);
  begin
    perform public.submit_room_times(rid,slots);
    raise exception '비멤버를 허용함';
  exception when raise_exception then
    if sqlerrm <> 'not a member' then raise; end if;
  end;
  perform public.join_by_code(code);
  assert (select count(submitted_at)=1 from public.room_members where room_id=rid);
  perform public.submit_room_times(rid,slots);
  perform public.submit_room_times(rid,slots);
  assert (select count(submitted_at)=2 from public.room_members where room_id=rid);
  assert (select count(*)=1 from public.notifications where room_id=rid and type='all_submitted');
  update public.user_settings set routine='[{"days":[0,1,2,3,4,5,6],"start":1140,"end":1200}]' where user_id=auth.uid();
  rid := public.create_room('다음 방','작품',120,d,d,null,2);
  assert exists(select from public.room_members where room_id=rid and submitted_at is not null);
  assert exists(select from public.availability where room_id=rid and start_min=1140 and end_min=1320);
end $$;
rollback;
