-- 0039 되돌리기: 함수만 이전으로. response_rev 칸, 초대·게스트 화면에 더한 값, 모든 응답은 남겨 둠
drop function public.confirm_room(uuid, date, int, boolean, boolean);
alter function public._confirm_room(uuid, date, int) rename to confirm_room;
revoke all on function public.confirm_room(uuid, date, int) from public, anon; grant execute on function public.confirm_room(uuid, date, int) to authenticated;
drop function public.ask_response(uuid); drop function public.link_room_home(uuid); drop function public.undo_link(uuid); drop function public.save_room_response(uuid, jsonb, int);
create or replace function public.room_busy(p_room uuid) returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_room) then raise exception 'not a member'; end if;
  return (select coalesce(json_agg(_busy_of(p_room, m.user_id)), '[]'::json) from room_members m
    where m.room_id = p_room and (m.submitted_at is not null or m.user_id = auth.uid()));
end $$;
drop function public._busy_masked(uuid, uuid); drop function public._busy_mr(uuid, uuid, boolean); drop function public._avail_mr(uuid, uuid);
create or replace function public._touch_response(p_user uuid, p_rooms uuid[]) returns void language sql set search_path = '' as $$
  update public.room_members set prefilled = prefilled where user_id = p_user and room_id = any(p_rooms) $$;
drop function public._room_complete(public.rooms);
