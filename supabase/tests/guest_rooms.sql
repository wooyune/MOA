-- 로컬 테스트 전용. 테스트 사용자와 모임은 모두 롤백된다.
begin;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); rid uuid; gid uuid;
  d date:=public.kst_today()+1; code text; other_code text; first_key jsonb; second_key jsonb;
  slots jsonb:=jsonb_build_array(jsonb_build_object('date',d,'start_min',1140,'end_min',1380));
begin
  assert not has_function_privilege('anon','public.guest_access(text,text,text,text,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.guest_access(text,text,text,text,jsonb)','execute');
  assert has_function_privilege('service_role','public.guest_access(text,text,text,text,jsonb)','execute');
  assert not has_table_privilege('authenticated','guest_private.sessions','select');
  assert not has_table_privilege('anon','public.room_guests','select');
  assert not has_table_privilege('authenticated','public.room_guests','update');
  insert into auth.users(id,email,aud,role)
    select id,id::text||'@guest.test','authenticated','authenticated' from unnest(array[a,b]) t(id);
  perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
  rid:=public.create_room('작품','작품',120,d,d+1,null,2);
  select invite_code into code from public.rooms where id=rid;
  perform public.submit_room_times(rid,slots);
  begin
    perform public.guest_access(code,'join',null,'게스트',null);
    raise exception 'opt-in required';
  exception when raise_exception then if sqlerrm<>'closed' then raise; end if; end;
  perform public.manage_guests(rid,true);
  assert (public.invite_preview(code)->>'guest_open')::boolean;
  first_key:=public.guest_access(code,'join',null,'게스트',null);
  gid:=(first_key->>'me')::uuid;
  assert first_key->>'session' is not null and first_key->>'recovery' is not null;
  perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true);
  assert public.invite_preview(code)->>'status'='full';
  assert (public.invite_preview(code)->>'guest_return')::boolean;
  assert public.join_by_code(code)->>'status'='full';
  begin
    perform public.manage_guests(rid,false,gid);
    raise exception 'removed by outsider';
  exception when raise_exception then if sqlerrm<>'host only' then raise; end if; end;
  set local role authenticated;
  assert not exists(select from public.room_guests where room_id=rid);
  reset role;
  perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
  select public.create_room('다른 방','작품',120,d,d+1,null,4) into strict rid;
  select invite_code into other_code from public.rooms where id=rid;
  perform public.manage_guests(rid,true);
  begin
    perform public.guest_access(other_code,'recover',first_key->>'recovery','게스트',null);
    raise exception 'wrong room';
  exception when raise_exception then if sqlerrm<>'invalid' then raise; end if; end;
  perform public.guest_access(other_code,'join',null,'Alice',null);
  begin
    perform public.guest_access(other_code,'join',null,'alice',null);
    raise exception 'duplicate nickname';
  exception when unique_violation then null; end;
  select id into rid from public.rooms where invite_code=code;
  perform public.manage_guests(rid,false);
  second_key:=public.guest_access(code,'recover',first_key->>'recovery','게스트',null);
  assert second_key->>'recovery'<>first_key->>'recovery';
  begin
    perform public.guest_access(code,'recover',first_key->>'recovery','게스트',null);
    raise exception 'replayed code';
  exception when raise_exception then if sqlerrm<>'invalid' then raise; end if; end;
  begin
    perform public.guest_access(code,'read',first_key->>'session',null,null);
    raise exception 'previous browser still active';
  exception when raise_exception then if sqlerrm<>'invalid' then raise; end if; end;
  begin
    perform public.guest_access(code,'save',second_key->>'session',null,'[]');
    raise exception 'empty response';
  exception when raise_exception then if sqlerrm<>'slots' then raise; end if; end;
  perform public.guest_access(code,'save',second_key->>'session',null,slots);
  perform public.guest_access(code,'save',second_key->>'session',null,slots);
  assert (select count(*)=1 from public.notifications where room_id=rid and type='all_submitted');
  perform public.confirm_room(rid,d,1140);
  assert (select count(*)=1 from public.events where meeting_room_id=rid and user_id=a);
  assert (public.guest_access(code,'read',second_key->>'session',null,null)#>>'{room,confirmed_date}')::date=d;
  begin
    perform public.guest_access(code,'save',second_key->>'session',null,slots);
    raise exception 'edited after confirmation';
  exception when raise_exception then if sqlerrm<>'confirmed' then raise; end if; end;
  perform public.delete_room(rid);
  assert public.invite_preview(code)->>'status'='deleted';
  assert not exists(select from public.room_guests where id=gid);
  assert not exists(select from guest_private.sessions where guest=gid);
end $$;
rollback;
