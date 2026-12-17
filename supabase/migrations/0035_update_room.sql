-- 모임방 편집: 방장이 이름·총원을 바꿈. 총원은 지금 들어온 사람(멤버 + 게스트)보다 적게 못 줄임.
-- 최소 인원이 새 총원 이상이 되면 "전원"(null)으로 되돌림. 줄인 총원으로 모두 응답이 끝났으면 후보 알림.
create or replace function public.update_room(p_room uuid, p_name text, p_capacity int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; n int; v_name text := btrim(coalesce(p_name, ''));
begin
  select * into r from public.rooms where id = p_room and host_id = (select auth.uid()) and ended_at is null for update;
  if r.id is null then raise exception '방장만 모임방을 고칠 수 있어요'; end if;
  if v_name = '' then v_name := r.game; end if;
  if char_length(v_name) > 20 then raise exception '모임 이름은 20자까지예요'; end if;
  if p_capacity is null or p_capacity < 2 or p_capacity > 20 then raise exception '총원은 2~20명이에요'; end if;
  n := (select count(*) from public.room_members where room_id = p_room)
     + (select count(*) from public.room_guests where room_id = p_room);
  if p_capacity < n then raise exception '이미 %명이 들어와 있어서 %명보다 줄일 수 없어요', n, n; end if;
  update public.rooms
     set name = v_name,
         capacity = p_capacity,
         min_members = case when min_members is not null and min_members >= p_capacity then null else min_members end
   where id = p_room;
  if r.capacity is distinct from p_capacity then perform public._room_filled(p_room); end if;
end $$;
revoke all on function public.update_room(uuid, text, int) from public, anon;
grant execute on function public.update_room(uuid, text, int) to authenticated;
