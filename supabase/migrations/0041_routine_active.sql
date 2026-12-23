-- 0041: 루틴 = 평소 플레이 가능 시간 (시작부터 끝까지. 예전에는 "시작할 수 있는 시간")
-- 저장된 값은 바꾸지 않음. 새 화면이 저장한 줄에는 "active": true가 붙고 그 시간 안에서만 계산함.
-- 표시가 없는 예전 값은 본인이 다시 저장할 때까지 예전처럼 플레이타임만큼 늘림. 되돌리기는 supabase/rollback/0041.sql
-- (0040은 일정 재확인 요청 자리로 비워 둠)

-- 하루 종일(0~24시)은 날짜별 [가능]과 같이 그날 23:30까지 언제 시작해도 됨
create or replace function public._home_day(p_user uuid, p_date date, p_mode text, p_play int)
returns table (state text, s int, e int, keep jsonb) language plpgsql stable set search_path = '' as $$
declare a public.avail_days; rt jsonb; x int; y int; act boolean;
begin
  select * into a from public.avail_days where user_id = p_user and date = p_date and mode = p_mode;
  if found then
    return query select case when a.kind = 'off' then 'off' else 'open' end,
      case a.kind when 'all' then 0 when 'time' then a.start_min end,
      case a.kind when 'all' then 1410 + p_play when 'time' then a.end_min end, a.keep;
    return;
  end if;
  select case p_mode when 'online' then routine else routine_offline end into rt from public.user_settings where user_id = p_user;
  if jsonb_typeof(rt) = 'array' and rt <> '[]'::jsonb then
    select min((t->>'start')::int), max((t->>'end')::int), bool_and(t->'active' is not distinct from 'true'::jsonb) into x, y, act
      from jsonb_array_elements(rt) t where t->'days' @> to_jsonb(extract(dow from p_date)::int);
  else rt := null; end if;
  return query select case when exists (select 1 from public.day_offs o where o.user_id = p_user and o.date = p_date) then 'off'
      when rt is null then 'unset' else 'open' end, x,
      case when not act then least(y + p_play, 2880) when x = 0 and y = 1440 then 1410 + p_play else y end, '[]'::jsonb;
end $$;

create or replace function public._own_dawn(p_room uuid, p_user uuid, p_date date, p_play int) returns void language plpgsql set search_path = '' as $$
declare spill int;
begin
  select max(least(end_min, p_play - 30)) into spill from public.availability
    where room_id = p_room and user_id = p_user and date = p_date and kind = 'free' and start_min = 0;
  -- 홈을 따라가는 날은 이미 전날 줄에 끝까지 적혀 있음. 24시에 끝난다고 한 날을 더 늘리지 않음
  if spill > 0 and not exists (select 1 from public.room_members m where m.room_id = p_room and m.user_id = p_user and m.linked_at is not null
      and not exists (select 1 from public.response_days t where t.room_id = p_room and t.user_id = p_user and t.date = p_date - 1 and t.pinned)) then
    update public.availability set end_min = 1440 + spill
      where room_id = p_room and user_id = p_user and date = p_date - 1 and kind = 'free' and end_min = 1440;
  end if;
end $$;
