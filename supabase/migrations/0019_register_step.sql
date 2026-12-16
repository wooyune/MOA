-- 모임방 등록 단계 되살리기: 링크·초대로 들어오면 "참여만"(등록 전).
-- 본인이 [내 캘린더로 등록]을 눌러야(register_room) 루틴·내 일정이 이 방 계산에 들어감.
-- 방장은 방을 만들 때 등록된 것으로 봄(create_room 그대로).
-- 등록 = room_members.submitted_at. 총원이 모두 "등록"하면 "후보가 나왔어요"(all_submitted).

-- 총원이 모두 등록했으면 모두에게 알림
create or replace function public._room_filled(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms; m record;
begin
  select * into r from rooms where id = p_room;
  if r.id is null or r.confirmed_date is not null or r.capacity is null then return; end if;
  if (select count(*) from room_members where room_id = p_room and submitted_at is not null) <> r.capacity then return; end if;
  for m in select user_id from room_members where room_id = p_room loop
    perform notify(m.user_id, 'all_submitted', p_room, null, jsonb_build_object('is_host', m.user_id = r.host_id));
  end loop;
end $$;
revoke execute on function public._room_filled(uuid) from public, anon, authenticated;

-- 링크로 들어오기: 참여만 (채우지 않음)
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
  return json_build_object('status', 'joined', 'room_id', r.id);
end $$;

-- 친구 초대: 참여만 (채우지 않음)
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
      perform notify(u, 'room_invite', p_room, auth.uid());
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- [내 캘린더로 등록]: 루틴(없으면 하루 종일)으로 채우고 등록 표시. 다 모이면 알림
create or replace function public.register_room(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms;
begin
  if not is_member(p_room) then raise exception 'not a member'; end if;
  select * into r from rooms where id = p_room for update;
  if r.confirmed_date is not null or r.ended_at is not null then raise exception '이미 확정된 모임이에요'; end if;
  if exists (select 1 from room_members where room_id = p_room and user_id = auth.uid() and submitted_at is not null) then return; end if;
  perform _prefill_member(p_room, auth.uid());
  update room_members set seen_at = coalesce(seen_at, now()) where room_id = p_room and user_id = auth.uid();
  perform _room_filled(p_room);
end $$;
grant execute on function public.register_room(uuid) to authenticated;

-- 방 멤버의 "안 되는 시간": 등록한 사람 것만 (등록 전인 사람의 캘린더는 방에 내보내지 않음)
create or replace function public.room_busy(p_room uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  r rooms;
begin
  if not is_member(p_room) then raise exception 'not a member'; end if;
  select * into r from rooms where id = p_room;
  return (
    select coalesce(json_agg(json_build_object(
      'user_id', m.user_id,
      'events', (select coalesce(json_agg(json_build_object(
          'id', e.id, 'kind', e.kind, 'date', e.date, 'start_min', e.start_min, 'end_min', e.end_min,
          'repeat_days', e.repeat_days, 'repeat_until', e.repeat_until, 'exceptions', e.exceptions)), '[]'::json)
        from events e
        where e.user_id = m.user_id
          and (e.scope_room_id is null or e.scope_room_id = p_room)
          and (e.meeting_room_id is distinct from p_room)
          and e.date <= r.range_end + 1
          and (e.repeat_days is not null or e.date >= r.range_start - 1)),
      'day_offs', (select coalesce(json_agg(d.date), '[]'::json) from day_offs d
        where d.user_id = m.user_id and d.date between r.range_start - 1 and r.range_end + 1)
    )), '[]'::json)
    from room_members m where m.room_id = p_room and (m.submitted_at is not null or m.user_id = auth.uid())
  );
end $$;

-- 협의 기간 끝 알림: "등록 전"인 사람 기준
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
    for m in select user_id from room_members where room_id = r.id and submitted_at is null and user_id <> r.host_id loop
      perform notify(m.user_id, 'deadline_member', r.id, null);
    end loop;
    if not r.kept then
      perform notify(r.host_id, 'deadline_host', r.id, null, jsonb_build_object(
        'pending', (select coalesce(jsonb_agg(display_name(user_id)), '[]'::jsonb) from room_members where room_id = r.id and submitted_at is null)));
    end if;
    update rooms set deadline_notified_at = now() where id = r.id;
  end loop;

  update rooms set ended_at = now()
  where confirmed_date is not null and ended_at is null
    and ((confirmed_date::timestamp + make_interval(mins => confirmed_start + playtime_min)) at time zone 'Asia/Seoul') + interval '1 day' < now();

  delete from notifications where read_at is not null and read_at < now() - interval '30 days';
end $$;

