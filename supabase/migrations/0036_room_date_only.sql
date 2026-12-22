-- 시간 협의 끄기: rooms.use_time = false면 날짜만 맞추는 방.
-- 플레이 시간·선호 시간대·멤버가 넣은 시간은 그대로 두고 계산에만 안 써서, 다시 켜면 시간까지 추천함.
-- 확정하면 시간 없는 일정(all_day, 그날 모임을 막음)으로 캘린더에 들어가고, 알림은 당일 오전 9시.
alter table public.rooms add column if not exists use_time boolean not null default true;

-- 인자가 하나 늘어 예전 함수를 지우고 새로 만듦(기본값이 있어 예전 앱에서 불러도 됨)
drop function if exists public.create_room(text,text,int,date,date,int,int,int,int);
create or replace function public.create_room(p_name text, p_game text, p_playtime int, p_start date, p_end date, p_min int, p_capacity int,
  p_pref_start int default 1140, p_pref_end int default 1440, p_use_time boolean default true) returns uuid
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
  insert into rooms (name, game, playtime_min, range_start, range_end, min_members, host_id, capacity, pref_start, pref_end, use_time)
  values (p_name, p_game, p_playtime, p_start, p_end, p_min, auth.uid(), p_capacity, p_pref_start, p_pref_end, coalesce(p_use_time, true))
  returning id into rid;
  insert into room_members (room_id, user_id, seen_at) values (rid, auth.uid(), now());
  -- 루틴이 없는 방장도 참여자처럼 방에서 직접 제출한다.
  if exists (select 1 from user_settings where user_id = auth.uid()
             and jsonb_typeof(routine) = 'array' and routine <> '[]'::jsonb) then
    perform _prefill_member(rid, auth.uid());
  end if;
  return rid;
end $$;
revoke all on function public.create_room(text,text,int,date,date,int,int,int,int,boolean) from public, anon;
grant execute on function public.create_room(text,text,int,date,date,int,int,int,int,boolean) to authenticated;

-- 만든 뒤에 바꾸기: 방장만, 확정 전에만. p_playtime을 주면 플레이 시간과 선호 시간대도 같이 바꿈(선호 null = 상관없음)
create or replace function public.set_room_time(p_room uuid, p_use_time boolean, p_playtime int default null,
  p_pref_start int default null, p_pref_end int default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_use_time is null then raise exception 'bad request'; end if;
  perform 1 from public.rooms where id = p_room and host_id = (select auth.uid()) and ended_at is null and confirmed_date is null for update;
  if not found then raise exception '방장만 확정 전에 바꿀 수 있어요'; end if;
  update public.rooms
     set use_time = p_use_time,
         playtime_min = coalesce(p_playtime, playtime_min),
         pref_start = case when p_playtime is null then pref_start else p_pref_start end,
         pref_end = case when p_playtime is null then pref_end else p_pref_end end
   where id = p_room;
end $$;
revoke all on function public.set_room_time(uuid, boolean, int, int, int) from public, anon;
grant execute on function public.set_room_time(uuid, boolean, int, int, int) to authenticated;

create or replace function public.confirm_room(p_room uuid, p_date date, p_start int) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  snapshot jsonb;
  m record;
begin
  select * into r from rooms where id = p_room and host_id = auth.uid() and ended_at is null for update;
  if r.id is null then raise exception 'host only'; end if;
  if not r.use_time then p_start := 0; end if;
  if p_start is null or p_start < 0 or p_start > 1410 or p_start % 30 <> 0 then raise exception 'bad start'; end if;
  update rooms set confirmed_date = p_date, confirmed_start = p_start, confirmed_at = now(), reminded_at = null where id = p_room;
  delete from events where meeting_room_id = p_room and kind = 'meeting';
  snapshot := jsonb_build_object(
    'name', r.name, 'game', r.game, 'playtime', r.playtime_min,
    'members', (select coalesce(jsonb_agg(jsonb_build_object('name', display_name(user_id), 'host', user_id = r.host_id) order by joined_at), '[]'::jsonb)
                from room_members where room_id = p_room));
  for m in select user_id from room_members where room_id = p_room loop
    insert into events (user_id, kind, title, date, start_min, end_min, meeting_room_id, meeting, all_day, blocks_day)
    values (m.user_id, 'meeting', r.name, p_date, p_start, case when r.use_time then p_start + r.playtime_min else 1440 end, p_room, snapshot, not r.use_time, not r.use_time);
    if m.user_id <> auth.uid() then
      update room_members set confirm_seen_at = null where room_id = p_room and user_id = m.user_id;
      perform notify(m.user_id, 'confirmed', p_room, auth.uid(), case when r.use_time
        then jsonb_build_object('date', p_date, 'start', p_start, 'end', p_start + r.playtime_min)
        else jsonb_build_object('date', p_date, 'date_only', true) end);
    else
      update room_members set confirm_seen_at = now() where room_id = p_room and user_id = m.user_id;
    end if;
  end loop;
end $$;

create or replace function public.run_jobs() returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  m record;
  starts timestamptz;
begin
  for r in select * from rooms where confirmed_date is not null and ended_at is null and reminded_at is null loop
    -- 날짜만 정한 모임은 시작 시간이 없어 당일 오전 9시~정오 사이에 한 번
    starts := (r.confirmed_date::timestamp + case when r.use_time then make_interval(mins => r.confirmed_start) else interval '12 hours' end) at time zone 'Asia/Seoul';
    if now() >= starts - (case when r.use_time then interval '30 minutes' else interval '3 hours' end) and now() < starts then
      for m in select user_id from room_members where room_id = r.id loop
        perform notify(m.user_id, 'reminder', r.id, null, case when r.use_time
          then jsonb_build_object('date', r.confirmed_date, 'start', r.confirmed_start)
          else jsonb_build_object('date', r.confirmed_date, 'date_only', true) end);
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
    and ((confirmed_date::timestamp + make_interval(mins => case when use_time then confirmed_start + playtime_min else 1440 end)) at time zone 'Asia/Seoul') + interval '1 day' < now();

  delete from notifications where read_at is not null and read_at < now() - interval '30 days';
end $$;

create or replace function public.invite_preview(p_code text) returns json
language plpgsql stable security definer set search_path='' as $$
declare r public.rooms; member boolean; cnt int; guests int;
begin
  select * into r from public.rooms where invite_code=p_code;
  if r.id is null then
    return json_build_object('status',case when exists(select from public.deleted_rooms where invite_code=p_code) then 'deleted' else 'invalid' end);
  end if;
  member := auth.uid() is not null and public.is_member(r.id);
  if r.ended_at is not null then
    return json_build_object('status',case when member then 'past' else 'ended' end,'room_id',r.id);
  end if;
  select count(*) into guests from public.room_guests where room_id=r.id;
  cnt := guests+(select count(*) from public.room_members where room_id=r.id);
  if not member and public._room_full(r.id) then
    return json_build_object('status','full','name',r.name,'capacity',r.capacity,'member_count',cnt,'guest_return',guests>0);
  end if;
  return json_build_object('status','ok',
    'room_id',r.id,'is_member',member,'name',r.name,'game',r.game,'inviter',public.display_name(r.host_id),
    'member_count',cnt,'capacity',r.capacity,'range_start',r.range_start,'range_end',r.range_end,'playtime',r.playtime_min,'use_time',r.use_time,
    'guest_open',r.allow_guests and r.confirmed_date is null and r.range_end>=public.kst_today() and not public._room_full(r.id),
    'guest_return',guests>0);
end $$;

create or replace function public.guest_access(p_code text,p_action text,p_secret text,p_name text,p_slots jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r public.rooms; g public.room_guests; token text; recovery text; first_response boolean;
  nick text:=btrim(p_name); checked_slots jsonb;
begin
  if p_action is null or p_action not in ('join','recover','read','save','leave','rotate') then raise exception 'invalid'; end if;
  select * into r from public.rooms where invite_code=p_code for update;
  if not found or r.ended_at is not null then raise exception 'gone'; end if;
  if p_action='join' then
    if not r.allow_guests or r.confirmed_date is not null or r.range_end<public.kst_today() or public._room_full(r.id)
    then raise exception 'closed'; end if;
    if nick is null or length(nick) not between 1 and 16 or nick ~ '[[:cntrl:]]' or nick !~ '[^[:space:]]' then raise exception 'nickname'; end if;
    if exists(select from public.room_members m where room_id=r.id and lower(public.display_name(m.user_id))=lower(nick))
    then raise exception 'duplicate'; end if;
    insert into public.room_guests(room_id,nickname) values (r.id,nick) returning * into g;
  else
    select a.* into g from public.room_guests a join guest_private.sessions s on s.guest=a.id
    where a.room_id=r.id and case when p_action='recover'
      then lower(a.nickname)=lower(nick) and s.recovery_hash=sha256(convert_to(p_secret,'UTF8'))
      else s.browser_hash=sha256(convert_to(p_secret,'UTF8')) end;
    if not found then raise exception 'invalid'; end if;
  end if;
  if p_action in ('join','recover','rotate') then
    token:=gen_random_uuid()::text;
    recovery:=replace(gen_random_uuid()::text,'-','');
    insert into guest_private.sessions values(g.id,sha256(convert_to(token,'UTF8')),sha256(convert_to(recovery,'UTF8')))
      on conflict(guest) do update set browser_hash=excluded.browser_hash,recovery_hash=excluded.recovery_hash;
  elsif p_action='leave' then
    delete from public.room_guests where id=g.id;
    return jsonb_build_object('left',true);
  elsif p_action='save' then
    if r.confirmed_date is not null then raise exception 'confirmed'; end if;
    if jsonb_typeof(p_slots) is distinct from 'array' or jsonb_array_length(p_slots)>2000 then raise exception 'slots'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('date',d.date,'start_min',d.start_min,'end_min',d.end_min)),'[]') into checked_slots
    from jsonb_to_recordset(p_slots) as d(date date,start_min int,end_min int)
    where d.date between r.range_start and r.range_end+1 and d.start_min>=0 and d.end_min<=1440
      and d.start_min<d.end_min and d.start_min%30=0 and d.end_min%30=0;
    first_response:=g.submitted_at is null;
    if jsonb_array_length(checked_slots)<>jsonb_array_length(p_slots) or (first_response and checked_slots='[]'::jsonb) then raise exception 'slots'; end if;
    update public.room_guests set slots=checked_slots,submitted_at=coalesce(submitted_at,now()) where id=g.id;
    if first_response then perform public._room_filled(r.id); end if;
  end if;
  return jsonb_build_object(
    'session',token,'recovery',recovery,'me',g.id,
    'room',jsonb_build_object('id',r.id,'name',r.name,'game',r.game,'capacity',r.capacity,'min_members',r.min_members,
      'range_start',r.range_start,'range_end',r.range_end,'playtime_min',r.playtime_min,'use_time',r.use_time,'pref_start',r.pref_start,
      'pref_end',r.pref_end,'confirmed_date',r.confirmed_date,'confirmed_start',r.confirmed_start),
    'guests',(select jsonb_agg(a order by joined_at) from public.room_guests a where room_id=r.id),
    'members',(select jsonb_agg(jsonb_build_object('id',m.user_id,'submitted',m.submitted_at is not null,
      'name',public.display_name(m.user_id)) order by m.joined_at) from public.room_members m where m.room_id=r.id),
    'avail',(select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'date',a.date,'start_min',a.start_min,'end_min',a.end_min,'kind',a.kind)),'[]')
      from public.availability a join public.room_members m using(room_id,user_id)
      where a.room_id=r.id and m.submitted_at is not null),
    'busy',(select coalesce(jsonb_agg(jsonb_build_object('user_id',m.user_id,
      'events',(select coalesce(jsonb_agg(jsonb_build_object('date',e.date,'start_min',e.start_min,'end_min',e.end_min,
        'repeat_days',e.repeat_days,'repeat_until',e.repeat_until,'exceptions',e.exceptions)),'[]')
        from public.events e where e.user_id=m.user_id and (e.scope_room_id is null or e.scope_room_id=r.id)
        and e.meeting_room_id is distinct from r.id and (not e.all_day or e.blocks_day)
        and e.date<=r.range_end+1 and (e.repeat_days is not null or e.date>=r.range_start-1)),
      'day_offs',(select coalesce(jsonb_agg(d.date),'[]') from public.day_offs d where d.user_id=m.user_id
        and d.date between r.range_start-1 and r.range_end+1))),'[]')
      from public.room_members m where m.room_id=r.id and m.submitted_at is not null));
end $$;

create or replace function public._records_src(p_cats jsonb)
returns table (
  source_key text, kind text, event_id uuid, series_id uuid, room_id uuid,
  collection_id uuid, category_id uuid, title text, d date, start_min int, end_min int
)
language sql stable security invoker set search_path = public as $$
  with cats as (
    select (x->>'cat')::uuid as cat, coalesce((x->>'def')::boolean, false) as def,
           (x->>'coll')::uuid as coll, (x->>'from')::date as f
    from jsonb_array_elements(coalesce(p_cats, '[]'::jsonb)) x
  ),
  gaps as (
    select coalesce((select records_gaps from user_settings where user_id = auth.uid()), '[]'::jsonb) as g
  ),
  ev as (
    select e.*, c.coll, c.f, c.cat, c.def
    from events e
    join cats c on (c.def and e.category_id is null) or (not c.def and e.category_id = c.cat)
    where e.user_id = auth.uid() and e.kind = 'personal' and e.scope_room_id is null
  ),
  occ as (
    select ev.*, g.d::date as od
    from ev
    cross join lateral generate_series(
      greatest(ev.date, coalesce(ev.f, ev.date)),
      case when ev.repeat_days is null or cardinality(ev.repeat_days) = 0 then ev.date
           else least(coalesce(ev.repeat_until, kst_today()), kst_today()) end,
      interval '1 day') as g(d)
    where ev.repeat_days is null or cardinality(ev.repeat_days) = 0
       or (extract(dow from g.d)::int = any(ev.repeat_days) and not (g.d::date = any(ev.exceptions)))
  )
  select 'e:' || o.series_id || ':' || o.od, 'event', o.id, o.series_id, null::uuid,
         o.coll, o.category_id, o.title, o.od,
         case when o.all_day then null else o.start_min end,
         case when o.all_day then null else o.end_min end
  from occ o, gaps
  where _kst_at(o.od, o.end_min) < now() and not _records_in_gap(gaps.g, o.od)
  union all
  select 'm:' || r.id, 'meeting', null::uuid, null::uuid, r.id,
         c.coll, rm.category_id, r.game, r.confirmed_date,
         case when r.use_time then r.confirmed_start end,
         case when r.use_time then r.confirmed_start + r.playtime_min end
  from room_members rm
  join rooms r on r.id = rm.room_id
  join cats c on not c.def and c.cat = rm.category_id
  cross join gaps
  where rm.user_id = auth.uid()
    and r.confirmed_date is not null
    and r.confirmed_date >= coalesce(c.f, r.confirmed_date)
    and _kst_at(r.confirmed_date, case when r.use_time then r.confirmed_start + r.playtime_min else 1440 end) < now()
    and not _records_in_gap(gaps.g, r.confirmed_date)
$$;

notify pgrst, 'reload schema';
