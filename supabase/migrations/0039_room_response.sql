-- 0039: 모임방 개선에 필요한 서버 쪽 (0037·0038 다음). 되돌리기는 supabase/rollback/0039.sql
-- 기존 줄을 고치거나 지우지 않음. 새 칸 하나와 함수만 더함.

-- 1) 응답 저장 번호: 다른 기기에서 먼저 바꾼 응답을 덮어쓰지 않게
alter table public.room_members add column response_rev int not null default 0;
-- 응답이 바뀔 때마다(저장·복원·안 돼요·되돌리기) 0037이 부르는 함수에서 번호도 올림
create or replace function public._touch_response(p_user uuid, p_rooms uuid[]) returns void language sql set search_path = '' as $$
  update public.room_members set prefilled = prefilled, response_rev = response_rev + 1 where user_id = p_user and room_id = any(p_rooms) $$;

-- 2) 한 번에 저장: 여러 날·여러 종류를 한 트랜잭션으로. 처음이면 제출까지. 하나라도 틀리면 아무것도 바뀌지 않음
-- p_items: [{"days":["2027-01-02"],"kind":"all|time|off|base","start":1140,"end":1380,"keep":[]}]
create function public.save_room_response(p_room uuid, p_items jsonb, p_rev int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r public.rooms; m public.room_members; it jsonb; k text; s int; e int; keep jsonb; ds date[]; seen date[] := '{}'; d date; h record; ap boolean; cid uuid; first boolean;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 400 then raise exception 'bad request'; end if;
  select apply_events into ap from public.user_settings where user_id = me for update;
  select * into r from public.rooms where id = p_room for update;
  select * into m from public.room_members where room_id = p_room and user_id = me for update;
  if m.user_id is null then raise exception 'not a member'; end if;
  if r.confirmed_date is not null or r.ended_at is not null then raise exception '이미 확정되거나 종료된 모임이에요'; end if;
  if p_rev is distinct from m.response_rev then raise exception '다른 기기에서 먼저 바꿨어요. 최신 응답을 확인해 주세요' using errcode = 'P0409'; end if;
  -- 먼저 전부 확인
  for it in select * from jsonb_array_elements(p_items) loop
    k := it->>'kind'; s := (it->>'start')::int; e := (it->>'end')::int;
    if k is null or k not in ('all','time','off','base') then raise exception 'bad request'; end if;
    ds := public._check_days(array(select x::date from jsonb_array_elements_text(it->'days') x), k, s, e);
    if ds && seen or exists (select 1 from unnest(ds) x where x not between r.range_start and r.range_end) then raise exception '날짜를 확인해 주세요'; end if;
    seen := seen || ds;
  end loop;
  first := m.submitted_at is null;
  if first then
    if public._has_home(me, r) then perform public._prefill_member(p_room, me);
    else
      if not exists (select 1 from jsonb_array_elements(p_items) x where x->>'kind' in ('all','time')) then raise exception '되는 날을 하나 이상 골라 주세요'; end if;
      update public.room_members set submitted_at = now(), linked_at = null, apply_events = ap, join_prompt = false where room_id = p_room and user_id = me;
      insert into public.response_days (room_id, user_id, date, state)
        select p_room, me, g::date, 'unset' from generate_series(greatest(r.range_start, public.kst_today()), r.range_end, interval '1 day') g on conflict do nothing;
    end if;
  end if;
  if seen <> '{}' then
    insert into public.avail_changes (user_id, days, rooms, home, before) values (me, seen, array[p_room], false, public._snap(me, seen, array[p_room], false)) returning id into cid;
    for it in select * from jsonb_array_elements(p_items) loop
      k := it->>'kind'; keep := public._check_keep(me, coalesce(it->'keep', '[]'));
      for d in select x::date from jsonb_array_elements_text(it->'days') x order by 1 loop
        if k = 'base' then
          select * into h from public._home_day(me, d, public._room_mode(r), r.playtime_min);
          perform public._put_day(r, me, d, h.state, h.s, h.e, h.keep, false, true);
        else
          perform public._put_day(r, me, d, case k when 'off' then 'off' else 'open' end, case k when 'all' then 0 when 'time' then (it->>'start')::int end,
            case k when 'all' then 1410 + r.playtime_min when 'time' then (it->>'end')::int end,
            coalesce((select jsonb_agg(z) from jsonb_array_elements(keep) z where abs((z->>'date')::date - d) <= 1), '[]'), true, ap);
        end if;
      end loop;
    end loop;
    update public.avail_changes set after = public._snap(me, seen, array[p_room], false) where id = cid;
  end if;
  if first then perform public._room_filled(p_room); end if;
  perform public._touch_response(me, array[p_room]);  -- 다른 멤버 화면에 실시간으로 (0037)
  return jsonb_build_object('change', case when first then null else cid end, 'rev', (select response_rev from public.room_members where room_id = p_room and user_id = me));
end $$;

-- 3) 개인정보: 다른 멤버의 일정은 "이 방에 낸 가능 시간과 겹치는 부분"만, 하루 단위로 합쳐서 줌
-- 일정 id, 반복 요일, 확정 모임 여부, 가능 시간 밖의 일정은 나가지 않음. 추천 계산 결과는 그대로
create function public._busy_mr(p_room uuid, p_user uuid, p_offs boolean default true) returns int4multirange language sql stable set search_path = '' as $$
  with r as (select range_start a, range_end b from public.rooms where id = p_room), j as (select public._busy_of(p_room, p_user) o),
  e as (select x.* from j, jsonb_to_recordset(j.o->'events') x(date date, start_min int, end_min int, repeat_days int[], repeat_until date, exceptions date[])),
  z as (
    select date d, start_min s, end_min t from e where coalesce(cardinality(repeat_days), 0) = 0
    union all select g::date, start_min, end_min from e, r, generate_series(greatest(e.date, r.a - 1), least(coalesce(e.repeat_until, r.b + 1), r.b + 1), interval '1 day') g
      where cardinality(repeat_days) > 0 and extract(dow from g)::int = any(repeat_days) and not g::date = any(coalesce(exceptions, '{}'))
    union all select x::date, 0, 1440 from j, jsonb_array_elements_text(j.o->'day_offs') x where p_offs)
  -- 예전에 "일정이 있어도 됨"으로 고친 날(start 0~24시)은 일정을 보지 않음 (lib/room.ts ignoresBusy와 같음)
  select coalesce((select range_agg(int4range((d - r.a) * 1440 + s, (d - r.a) * 1440 + t)) from z, r where t > s), '{}'::int4multirange)
    - coalesce((select range_agg(int4range((v.date - r.a) * 1440, (v.date - r.a) * 1440 + 1440)) from public.availability v, r
        where v.room_id = p_room and v.user_id = p_user and v.kind = 'start' and v.start_min = 0 and v.end_min >= 1440), '{}'::int4multirange)
$$;
create function public._avail_mr(p_room uuid, p_user uuid) returns int4multirange language sql stable set search_path = '' as $$
  select coalesce(range_agg(int4range((v.date - r.range_start) * 1440 + v.start_min, (v.date - r.range_start) * 1440 + v.end_min)), '{}'::int4multirange)
  from public.availability v join public.rooms r on r.id = v.room_id where v.room_id = p_room and v.user_id = p_user and v.kind = 'free' and v.end_min > v.start_min
$$;
create function public._busy_masked(p_room uuid, p_user uuid) returns jsonb language sql stable set search_path = '' as $$
  with r as (select range_start a from public.rooms where id = p_room), o as (select public._busy_of(p_room, p_user) o),
  x as (select unnest(public._busy_mr(p_room, p_user, false) * public._avail_mr(p_room, p_user)) q),
  p as (select g d, greatest(lower(q), g * 1440) - g * 1440 s, least(upper(q), (g + 1) * 1440) - g * 1440 t from x, generate_series(floor(lower(q) / 1440.0)::int, floor((upper(q) - 1) / 1440.0)::int) g)
  select jsonb_build_object('user_id', p_user, 'day_offs', o.o->'day_offs', 'unset', o.o->'unset', 'events', coalesce((
    select jsonb_agg(jsonb_build_object('id', 'x' || d || '-' || s, 'kind', 'personal', 'date', r.a + d, 'start_min', s, 'end_min', t, 'repeat_days', null, 'repeat_until', null, 'exceptions', '[]'::jsonb) order by d, s) from p, r), '[]')) from o
$$;
create or replace function public.room_busy(p_room uuid) returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_room) then raise exception 'not a member'; end if;
  return (select coalesce(json_agg(case when m.user_id = auth.uid() then _busy_of(p_room, m.user_id) else _busy_masked(p_room, m.user_id) end), '[]'::json) from room_members m
    where m.room_id = p_room and (m.submitted_at is not null or m.user_id = auth.uid()));
end $$;

-- 4) 초대 화면에 온라인·오프라인
do $$ declare f text := pg_get_functiondef('public.invite_preview(text)'::regprocedure); g text; begin
  g := replace(f, '''use_time'',r.use_time,', '''use_time'',r.use_time,''meet_mode'',r.meet_mode,');
  if g = f then raise exception 'invite_preview가 바뀌어서 고치지 못함'; end if; execute g; end $$;

-- 게스트 화면에도 진행 방식과 방장이 누구인지 (계정 id는 app/api/guest가 가림)
do $$ declare f text := pg_get_functiondef('public.guest_access(text,text,text,text,jsonb)'::regprocedure); g text; h text; begin
  g := replace(f, '''use_time'',r.use_time,', '''use_time'',r.use_time,''meet_mode'',r.meet_mode,');
  h := replace(g, '''submitted'',m.submitted_at is not null,', '''submitted'',m.submitted_at is not null,''host'',m.user_id=r.host_id,');
  if g = f or h = g then raise exception 'guest_access가 바뀌어서 고치지 못함'; end if; execute h; end $$;

-- 개편 전 응답을 홈 가능일과 연결하기. 바로 되돌릴 수 있게 연결 전 응답을 통째로 적어 둠 (방에서 고친 날은 그대로)
create function public.link_room_home(p_room uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r public.rooms; m public.room_members; ds date[]; cid uuid;
begin
  perform 1 from public.user_settings where user_id = me for update;
  select * into r from public.rooms where id = p_room and confirmed_date is null and ended_at is null for update;
  select * into m from public.room_members where room_id = p_room and user_id = me and submitted_at is not null for update;
  if r.id is null or m.user_id is null then raise exception 'not a member'; end if;
  if m.linked_at is not null then raise exception '이미 홈 가능일과 연결된 응답이에요'; end if;
  ds := array(select g::date from generate_series(greatest(r.range_start, public.kst_today()) - 1, r.range_end + 1, interval '1 day') g);
  insert into public.avail_changes (user_id, days, rooms, home, before) values (me, ds, array[p_room], false,
    public._snap(me, ds, array[p_room], false) || jsonb_build_object('apply', m.apply_events)) returning id into cid;
  perform public.restore_room_days(p_room, null, false);
  perform public._touch_response(me, array[p_room]);
  update public.avail_changes set after = public._snap(me, ds, array[p_room], false) where id = cid;
  return cid;
end $$;
create function public.undo_link(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c public.avail_changes;
begin
  select * into c from public.avail_changes where id = p_id and user_id = auth.uid() and before ? 'apply';
  if c.id is null then raise exception '되돌릴 수 없어요'; end if;
  update public.room_members set linked_at = null, apply_events = (c.before->>'apply')::boolean where room_id = c.rooms[1] and user_id = c.user_id;
  perform public.undo_avail_change(p_id);  -- 그사이 응답이 바뀌었으면 여기서 멈추고 전부 취소됨
end $$;

-- 5) 미응답자에게 응답 요청: 방장만, 사람마다 하루 한 번. 이미 낸 사람은 건너뜀
create function public.ask_response(p_room uuid) returns int language plpgsql security definer set search_path = '' as $$
declare u uuid; n int := 0;
begin
  perform 1 from public.rooms where id = p_room and host_id = auth.uid() and confirmed_date is null and ended_at is null for update;
  if not found then raise exception '방장만 확정 전에 요청할 수 있어요'; end if;
  for u in update public.room_members set reminded_at = now() where room_id = p_room and submitted_at is null and user_id <> auth.uid()
      and (reminded_at is null or (reminded_at at time zone 'Asia/Seoul')::date < public.kst_today()) returning user_id loop
    perform public.notify(u, 'submit_reminder', p_room, auth.uid()); n := n + 1;
  end loop;
  return n;
end $$;

-- 6) 확정: 화면에서만 막던 조건을 서버에서도 확인하고, 두 번 눌러도 한 번만
create function public._room_complete(r public.rooms) returns boolean language sql stable set search_path = '' as $$
  select count(*) >= greatest(2, coalesce(r.capacity, count(*))) and bool_and(x.s is not null) from (
    select submitted_at s from public.room_members where room_id = r.id union all select submitted_at from public.room_guests where room_id = r.id) x
$$;
alter function public.confirm_room(uuid, date, int) rename to _confirm_room;
create function public.confirm_room(p_room uuid, p_date date, p_start int, p_date_only boolean default null, p_direct boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  select * into r from public.rooms where id = p_room and host_id = auth.uid() and ended_at is null for update;
  if r.id is null then raise exception 'host only'; end if;
  if r.confirmed_date is not null then
    if r.confirmed_date = p_date and (r.confirmed_start = p_start or not r.use_time) then return; end if;
    raise exception '이미 확정된 모임이에요';
  end if;
  -- 방장이 직접 정한 날(p_direct): 추천·응답·조율 기간과 상관없이 오늘부터 1년 안. 혼자인 방은 안 됨(확정하면 새로 못 들어옴)
  if p_direct then
    if (select count(*) from public.room_members where room_id = p_room) + (select count(*) from public.room_guests where room_id = p_room) < 2 then raise exception '참여자가 들어온 뒤에 확정할 수 있어요'; end if;
    if p_date is null or p_date not between public.kst_today() and public.kst_today() + 366 then raise exception '날짜를 확인해 주세요'; end if;
  else
    if not public._room_complete(r) then raise exception '모두 응답하면 확정할 수 있어요'; end if;
    if p_date is null or p_date not between greatest(r.range_start, public.kst_today()) and r.range_end then raise exception '날짜를 확인해 주세요'; end if;
  end if;
  -- null = 방 설정 그대로(예전 화면), true = 시간은 나중에, false = 고른 시작 시간으로
  if p_date_only is not null then update public.rooms set use_time = not p_date_only where id = p_room and use_time = p_date_only; end if;
  perform public._confirm_room(p_room, p_date, p_start);
end $$;

do $$ declare f text; begin
  foreach f in array array['_busy_mr(uuid,uuid,boolean)','_avail_mr(uuid,uuid)','_busy_masked(uuid,uuid)','_room_complete(public.rooms)','_confirm_room(uuid,date,int)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated, service_role'; end loop;
  foreach f in array array['save_room_response(uuid,jsonb,int)','link_room_home(uuid)','undo_link(uuid)','ask_response(uuid)','confirm_room(uuid,date,int,boolean,boolean)','room_busy(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;
