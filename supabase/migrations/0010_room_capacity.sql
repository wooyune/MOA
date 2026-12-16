-- 모임방 총원(방장 포함). 총원이 다 들어오고 모두 기입해야 "모두 기입 완료"로 보고 후보를 냅니다.
-- 예전 방(총원 없음)은 지금 멤버 수를 총원으로 봅니다. 예전 create_room(6개 인자)은 배포 전환 동안 남겨 둡니다.
alter table public.rooms add column if not exists capacity int check (capacity between 2 and 20);

create or replace function public.create_room(p_name text, p_game text, p_playtime integer, p_start date, p_end date, p_min integer, p_capacity integer)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  rid uuid;
  today date := kst_today();
  max_end date := (date_trunc('month', today) + interval '13 months' - interval '1 day')::date;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_start < today then raise exception '지난 날은 고를 수 없어요'; end if;
  if p_end > max_end then raise exception '날짜 범위가 너무 길어요'; end if;
  if p_capacity is null or p_capacity < 2 or p_capacity > 20 then raise exception '총원은 2~20명이에요'; end if;
  if p_min is not null and (p_min < 2 or p_min >= p_capacity) then raise exception '최소 인원은 총원보다 적어야 해요'; end if;
  insert into rooms (name, game, playtime_min, range_start, range_end, min_members, host_id, capacity)
  values (p_name, p_game, p_playtime, p_start, p_end, p_min, auth.uid(), p_capacity)
  returning id into rid;
  insert into room_members (room_id, user_id) values (rid, auth.uid());
  return rid;
end $$;

create or replace function public._room_full(p_room uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select r.capacity is not null and (select count(*) from room_members where room_id = r.id) >= r.capacity from rooms r where r.id = p_room $$;

create or replace function public.join_by_code(p_code text)
returns json language plpgsql security definer set search_path = public
as $$
declare r rooms;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into r from rooms where invite_code = p_code;
  if r.id is null then
    return json_build_object('status', case when exists (select 1 from deleted_rooms where invite_code = p_code) then 'deleted' else 'invalid' end);
  end if;
  if exists (select 1 from room_members where room_id = r.id and user_id = auth.uid()) then
    return json_build_object('status', case when r.ended_at is not null then 'past' else 'member' end, 'room_id', r.id);
  end if;
  if r.ended_at is not null then return json_build_object('status', 'ended'); end if;
  if exists (select 1 from room_bans where room_id = r.id and user_id = auth.uid()) then
    return json_build_object('status', 'banned');
  end if;
  perform 1 from rooms where id = r.id for update; -- 동시에 들어와 총원을 넘지 않게
  if _room_full(r.id) then return json_build_object('status', 'full'); end if;
  insert into room_members (room_id, user_id, via_link, join_prompt) values (r.id, auth.uid(), true, true);
  return json_build_object('status', 'joined', 'room_id', r.id);
end $$;

create or replace function public.invite_friends(p_room uuid, p_users uuid[])
returns integer language plpgsql security definer set search_path = public
as $$
declare u uuid; n int := 0;
begin
  if not is_member(p_room) then raise exception 'not a member'; end if;
  perform 1 from rooms where id = p_room for update;
  foreach u in array p_users loop
    exit when _room_full(p_room);
    if is_friend(u)
       and not exists (select 1 from blocks where blocker = u and blocked = auth.uid())
       and not exists (select 1 from room_bans where room_id = p_room and user_id = u)
       and not exists (select 1 from room_members where room_id = p_room and user_id = u) then
      insert into room_members (room_id, user_id) values (p_room, u);
      perform notify(u, 'room_invite', p_room, auth.uid());
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function public.invite_preview(p_code text)
returns json language plpgsql stable security definer set search_path = public
as $$
declare r rooms; member boolean; cnt int;
begin
  select * into r from rooms where invite_code = p_code;
  if r.id is null then
    if exists (select 1 from deleted_rooms where invite_code = p_code) then return json_build_object('status', 'deleted'); end if;
    return json_build_object('status', 'invalid');
  end if;
  member := auth.uid() is not null and exists (select 1 from room_members where room_id = r.id and user_id = auth.uid());
  if r.ended_at is not null then
    return json_build_object('status', case when member then 'past' else 'ended' end, 'room_id', r.id);
  end if;
  cnt := (select count(*) from room_members where room_id = r.id);
  if not member and r.capacity is not null and cnt >= r.capacity then
    return json_build_object('status', 'full', 'name', r.name, 'capacity', r.capacity);
  end if;
  return json_build_object('status', 'ok', 'room_id', r.id, 'name', r.name, 'game', r.game,
    'inviter', display_name(r.host_id), 'member_count', cnt, 'capacity', r.capacity, 'is_member', member);
end $$;

-- 모두 기입 완료 = (총원이 있으면) 총원만큼 들어왔고 모두 기입
create or replace function public.submit_availability(p_room uuid, p_candidates integer default 0)
returns boolean language plpgsql security definer set search_path = public
as $$
declare first_time boolean; r rooms; m record; cnt int;
begin
  if not is_member(p_room) then raise exception 'not a member'; end if;
  select * into r from rooms where id = p_room;
  update room_members set submitted_at = now(), join_prompt = false
  where room_id = p_room and user_id = auth.uid() and submitted_at is null;
  first_time := found;
  cnt := (select count(*) from room_members where room_id = p_room);
  if first_time and r.confirmed_date is null
     and cnt >= coalesce(r.capacity, 2)
     and not exists (select 1 from room_members where room_id = p_room and submitted_at is null) then
    for m in select user_id from room_members where room_id = p_room loop
      perform notify(m.user_id, 'all_submitted', p_room, null,
        jsonb_build_object('candidates', p_candidates, 'is_host', m.user_id = r.host_id));
    end loop;
    return true;
  end if;
  return false;
end $$;

revoke all on function public.create_room(text, text, integer, date, date, integer, integer), public._room_full(uuid) from public;
grant execute on function public.create_room(text, text, integer, date, date, integer, integer) to authenticated;
