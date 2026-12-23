-- 로컬 DB에서 0042 이후 실행. 정한 인원이 덜 차도 들어온 사람이 모두 응답했으면 추천 일정으로 확정된다.
begin;
insert into auth.users (id,email,aud,role) values
 ('a0420000-0000-0000-0000-000000000001','host42@example.test','authenticated','authenticated'),
 ('a0420000-0000-0000-0000-000000000002','member42@example.test','authenticated','authenticated');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0420000-0000-0000-0000-000000000001","role":"authenticated"}';
do $$
declare
  d date := public.kst_today()+1;
  rid uuid;
  code text;
  slots jsonb := jsonb_build_array(jsonb_build_object('date',d,'start_min',1140,'end_min',1380));
begin
  rid := public.create_room('작품','작품',120,d,d+1,null,4);
  select invite_code into code from public.rooms where id=rid;
  perform public.submit_room_times(rid,slots);
  -- 방장 혼자면 응답했어도 안 됨
  begin
    perform public.confirm_room(rid,d,1140);
    raise exception '혼자 확정됨';
  exception when raise_exception then
    if sqlerrm <> '모두 응답하면 확정할 수 있어요' then raise; end if;
  end;
  perform set_config('request.jwt.claims','{"sub":"a0420000-0000-0000-0000-000000000002","role":"authenticated"}',true);
  perform public.join_by_code(code);
  perform set_config('request.jwt.claims','{"sub":"a0420000-0000-0000-0000-000000000001","role":"authenticated"}',true);
  -- 들어온 사람 중 응답 안 한 사람이 있으면 그대로 안 됨
  begin
    perform public.confirm_room(rid,d,1140);
    raise exception '응답 전 확정됨';
  exception when raise_exception then
    if sqlerrm <> '모두 응답하면 확정할 수 있어요' then raise; end if;
  end;
  perform set_config('request.jwt.claims','{"sub":"a0420000-0000-0000-0000-000000000002","role":"authenticated"}',true);
  perform public.submit_room_times(rid,slots);
  perform set_config('request.jwt.claims','{"sub":"a0420000-0000-0000-0000-000000000001","role":"authenticated"}',true);
  -- 4명 중 2명만 들어왔지만 둘 다 응답함
  perform public.confirm_room(rid,d,1140);
  assert (select confirmed_date=d and confirmed_start=1140 from public.rooms where id=rid);
  assert not has_function_privilege('authenticated','public._room_complete(public.rooms)','execute');
end $$;
rollback;
