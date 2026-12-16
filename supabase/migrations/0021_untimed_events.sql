-- 시간 없는 일정 (H-01/H-02)
-- all_day: 시간을 정하지 않은 일정. 예전 앱이 깨지지 않게 시간 칸은 0~24시로 채워 둠
-- blocks_day: 시간 없는 일정이 그날 모임을 막는지 (false = 모임방에 영향 없음)
alter table events add column if not exists all_day boolean not null default false;
alter table events add column if not exists blocks_day boolean not null default false;
alter table events add constraint events_all_day_check
  check (not all_day or (start_min = 0 and end_min = 1440));
alter table events add constraint events_blocks_day_check
  check (all_day or not blocks_day);

-- 모임방 계산: 영향 없는 시간 없는 일정은 내보내지 않음 (하루 종일 안 됨은 0~24시 그대로 → 예전 앱도 맞게 계산)
create or replace function public.room_busy(p_room uuid)
 returns json
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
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
          and (not e.all_day or e.blocks_day)
          and e.date <= r.range_end + 1
          and (e.repeat_days is not null or e.date >= r.range_start - 1)),
      'day_offs', (select coalesce(json_agg(d.date), '[]'::json) from day_offs d
        where d.user_id = m.user_id and d.date between r.range_start - 1 and r.range_end + 1)
    )), '[]'::json)
    from room_members m where m.room_id = p_room and (m.submitted_at is not null or m.user_id = auth.uid())
  );
end $function$;

-- 친구 시간표: 시간 없는 일정 표시도 같이
create or replace function public.friend_calendar(p_friend uuid)
 returns json
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  vis text;
begin
  if not is_friend(p_friend) then raise exception 'not a friend'; end if;
  select visibility into vis from user_settings where user_id = p_friend;
  if vis = 'private' then
    return json_build_object('visibility', vis, 'events', '[]'::json, 'day_offs', '[]'::json);
  end if;
  return json_build_object(
    'visibility', vis,
    'events', (select coalesce(json_agg(json_build_object(
        'id', id, 'kind', kind, 'title', case when vis = 'title' then title end,
        'date', date, 'start_min', start_min, 'end_min', end_min, 'all_day', all_day, 'blocks_day', blocks_day,
        'repeat_days', repeat_days, 'repeat_until', repeat_until, 'exceptions', exceptions)), '[]'::json)
      from events where user_id = p_friend and scope_room_id is null),
    'day_offs', (select coalesce(json_agg(date), '[]'::json) from day_offs where user_id = p_friend)
  );
end $function$;
