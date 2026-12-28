-- 0048 되돌리기. 이미 낸 응답과 확정 일정은 그대로 남음. 모임 안내(링크 포함)·재조율 요청·회차 번호·바로 앞 일정은 사라지니, 남겨야 하면 room_info와 rooms(series_id, episode, changed_from)를 먼저 내보내 둠
do $$ declare f text := pg_get_functiondef('public.guest_access(text,text,text,text,jsonb)'::regprocedure); g text; begin
  g := regexp_replace(f, '''asks'',\(select coalesce.*?''session'',token,', '''session'',token,');
  if g = f then raise exception 'guest_access가 바뀌어서 되돌리지 못함'; end if; execute g; end $$;
do $$ declare f text := pg_get_functiondef('public.records_sync(boolean)'::regprocedure); g text; begin
  g := regexp_replace(f, '\n    and not \(p\.source_type = ''meeting''.*?>= now\(\)\)\)', '');
  if g = f then raise exception 'records_sync가 바뀌어서 되돌리지 못함'; end if; execute g; end $$;
drop trigger rooms_close_rechecks on public.rooms;
drop trigger rooms_clear_changed_from on public.rooms;
drop function public._clear_changed_from();
drop function public.send_recheck(uuid,date,int,uuid[]), public.cancel_recheck(uuid), public.answer_recheck(uuid,text), public.guest_recheck(text,text,uuid,text),
  public._recheck_done(public.recheck_requests,public.rooms,text), public._recheck_open(public.recheck_requests,public.rooms,text), public._close_rechecks(),
  public._all_can(public.rooms,date,int,int), public._can_at(public.rooms,uuid,date,int,int), public._guest_mr(uuid), public._fits(int4multirange,int4multirange,int,int),
  public.set_room_info(uuid,jsonb,boolean), public._clean_links(jsonb), public._recheck_due(date,int,int), public.change_confirmed(uuid,date,int), public.add_my_meeting(uuid), public.invite_past_members(uuid,uuid[]), public._shares_room(uuid,uuid), public.set_room_series(uuid,int,uuid);
drop table public.recheck_requests, public.room_info;
drop trigger group_members on public.record_groups;
create trigger group_members before insert or update of people on public.record_groups for each row execute function public.validate_play_people();
drop function public.validate_group_people();
alter table public.rooms drop column series_id, drop column episode, drop column changed_from;
notify pgrst, 'reload schema';
