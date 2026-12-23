-- 0041 되돌리기: 함수만 이전으로. 저장된 루틴은 남겨 둠 ("active" 표시는 무시되고 다시 시작 가능한 시간으로 계산됨)
create or replace function public._home_day(p_user uuid, p_date date, p_mode text, p_play int)
returns table (state text, s int, e int, keep jsonb) language plpgsql stable set search_path = '' as $$
declare a public.avail_days; rt jsonb; x int; y int;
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
    select min((t->>'start')::int), max((t->>'end')::int) into x, y
      from jsonb_array_elements(rt) t where t->'days' @> to_jsonb(extract(dow from p_date)::int);
  else rt := null; end if;
  return query select case when exists (select 1 from public.day_offs o where o.user_id = p_user and o.date = p_date) then 'off'
      when rt is null then 'unset' else 'open' end, x, least(y + p_play, 2880), '[]'::jsonb;
end $$;

create or replace function public._own_dawn(p_room uuid, p_user uuid, p_date date, p_play int) returns void language plpgsql set search_path = '' as $$
declare spill int;
begin
  select max(least(end_min, p_play - 30)) into spill from public.availability
    where room_id = p_room and user_id = p_user and date = p_date and kind = 'free' and start_min = 0;
  if spill > 0 then
    update public.availability set end_min = 1440 + spill
      where room_id = p_room and user_id = p_user and date = p_date - 1 and kind = 'free' and end_min = 1440;
  end if;
end $$;
