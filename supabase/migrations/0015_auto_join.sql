-- 모임방 흐름 개편: 들어오는 순간 서버가 루틴으로 채우고 "기입 완료"로 봄.
-- 선호 시작 시간대(pref_start~pref_end, 분. 끝이 1440을 넘으면 다음 날 새벽까지), 처음 연 시각(seen_at).

alter table public.rooms add column if not exists pref_start int;
alter table public.rooms add column if not exists pref_end int;
alter table public.rooms drop constraint if exists rooms_pref_check;
alter table public.rooms add constraint rooms_pref_check check (
  (pref_start is null and pref_end is null)
  or (pref_start between 0 and 1410 and pref_end > pref_start and pref_end <= pref_start + 1440)
);

alter table public.room_members add column if not exists seen_at timestamptz;

-- 루틴(없으면 하루 종일)으로 이 방의 가능 시간을 채우고 기입 완료로 표시. 이미 줄이 있으면 채우지 않음
create or replace function public._prefill_member(p_room uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  rt jsonb;
  d date;
  s int;
  e int;
begin
  select * into r from rooms where id = p_room;
  if r.id is null then return; end if;
  if r.confirmed_date is null
     and not exists (select 1 from availability where room_id = p_room and user_id = p_user) then
    select routine into rt from user_settings where user_id = p_user;
    for d in select generate_series(greatest(r.range_start, kst_today()), r.range_end, interval '1 day')::date loop
      if rt is null or jsonb_typeof(rt) <> 'array' or jsonb_array_length(rt) = 0 then
        insert into availability (room_id, user_id, date, start_min, end_min) values (p_room, p_user, d, 0, 1440);
      else
        select min((x->>'start')::int), max((x->>'end')::int) into s, e
        from jsonb_array_elements(rt) x where x->'days' @> to_jsonb(extract(dow from d)::int);
        if s is not null then
          e := e + r.playtime_min; -- 루틴은 "시작할 수 있는 시간"이라 플레이 시간만큼 뒤까지
          insert into availability (room_id, user_id, date, start_min, end_min) values (p_room, p_user, d, s, least(e, 1440));
          if e > 1440 then
            insert into availability (room_id, user_id, date, start_min, end_min) values (p_room, p_user, d + 1, 0, least(e - 1440, 1440));
          end if;
        end if;
      end if;
    end loop;
  end if;
  update room_members set prefilled = true, submitted_at = coalesce(submitted_at, now()), join_prompt = false
  where room_id = p_room and user_id = p_user;
end $$;

-- 총원이 막 찼으면 모두에게 "후보가 나왔어요" (kind는 예전 이름 all_submitted 그대로)
create or replace function public._room_filled(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms; m record;
begin
  select * into r from rooms where id = p_room;
  if r.id is null or r.confirmed_date is not null or r.capacity is null then return; end if;
  if (select count(*) from room_members where room_id = p_room) <> r.capacity then return; end if;
  for m in select user_id from room_members where room_id = p_room loop
    perform notify(m.user_id, 'all_submitted', p_room, null, jsonb_build_object('is_host', m.user_id = r.host_id));
  end loop;
end $$;

revoke execute on function public._prefill_member(uuid, uuid) from public, anon, authenticated;
revoke execute on function public._room_filled(uuid) from public, anon, authenticated;

drop function if exists public.create_room(text, text, int, date, date, int, int);
create or replace function public.create_room(p_name text, p_game text, p_playtime int, p_start date, p_end date, p_min int, p_capacity int,
  p_pref_start int default 1140, p_pref_end int default 1440) returns uuid
language plpgsql security definer set search_path = public as $$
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
  insert into rooms (name, game, playtime_min, range_start, range_end, min_members, host_id, capacity, pref_start, pref_end)
  values (p_name, p_game, p_playtime, p_start, p_end, p_min, auth.uid(), p_capacity, p_pref_start, p_pref_end)
  returning id into rid;
  insert into room_members (room_id, user_id, seen_at) values (rid, auth.uid(), now());
  perform _prefill_member(rid, auth.uid());
  return rid;
end $$;

create or replace function public.join_by_code(p_code text) returns json
language plpgsql security definer set search_path = public as $$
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
  perform 1 from rooms where id = r.id for update;
  if _room_full(r.id) then return json_build_object('status', 'full'); end if;
  insert into room_members (room_id, user_id, via_link) values (r.id, auth.uid(), true);
  perform _prefill_member(r.id, auth.uid());
  perform _room_filled(r.id);
  return json_build_object('status', 'joined', 'room_id', r.id);
end $$;

create or replace function public.invite_friends(p_room uuid, p_users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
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
      perform _prefill_member(p_room, u);
      perform notify(u, 'room_invite', p_room, auth.uid());
      n := n + 1;
    end if;
  end loop;
  if n > 0 then perform _room_filled(p_room); end if;
  return n;
end $$;

-- 미기입 알림(2일)은 없앰. 협의 기간 끝 알림은 "아직 안 본 사람" 기준
create or replace function public.run_jobs() returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  m record;
  starts timestamptz;
begin
  for r in select * from rooms where confirmed_date is not null and ended_at is null and reminded_at is null loop
    starts := (r.confirmed_date::timestamp + make_interval(mins => r.confirmed_start)) at time zone 'Asia/Seoul';
    if now() >= starts - interval '30 minutes' and now() < starts then
      for m in select user_id from room_members where room_id = r.id loop
        perform notify(m.user_id, 'reminder', r.id, null, jsonb_build_object('date', r.confirmed_date, 'start', r.confirmed_start));
      end loop;
      update rooms set reminded_at = now() where id = r.id;
    end if;
  end loop;

  for r in select * from rooms where confirmed_date is null and ended_at is null and deadline_notified_at is null and created_at < now() - interval '14 days' loop
    for m in select user_id from room_members where room_id = r.id and seen_at is null and user_id <> r.host_id loop
      perform notify(m.user_id, 'deadline_member', r.id, null);
    end loop;
    if not r.kept then
      perform notify(r.host_id, 'deadline_host', r.id, null, jsonb_build_object(
        'pending', (select coalesce(jsonb_agg(display_name(user_id)), '[]'::jsonb) from room_members where room_id = r.id and seen_at is null)));
    end if;
    update rooms set deadline_notified_at = now() where id = r.id;
  end loop;

  update rooms set ended_at = now()
  where confirmed_date is not null and ended_at is null
    and ((confirmed_date::timestamp + make_interval(mins => confirmed_start + playtime_min)) at time zone 'Asia/Seoul') + interval '1 day' < now();

  delete from notifications where read_at is not null and read_at < now() - interval '30 days';
end $$;

-- 예전 멤버: 방을 열어 채워졌던 사람은 본 것으로, 안 채워진 사람은 지금 채움
update public.room_members set seen_at = coalesce(seen_at, joined_at) where prefilled and seen_at is null;
do $$
declare m record;
begin
  for m in select rm.room_id, rm.user_id from room_members rm join rooms r on r.id = rm.room_id
           where r.ended_at is null and r.confirmed_date is null loop
    perform _prefill_member(m.room_id, m.user_id);
  end loop;
end $$;
