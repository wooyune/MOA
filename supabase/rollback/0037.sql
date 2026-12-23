-- 0037 되돌리기: 함수와 트리거만 이전으로. 새 칸·표와 그 안의 데이터는 남겨 둠
drop trigger availability_guard on public.availability; drop trigger day_offs_old on public.day_offs;
drop trigger settings_sync on public.user_settings; drop trigger rooms_sync on public.rooms;
drop function public.create_room(text,text,int,date,date,int,int,int,int,boolean,text);
CREATE OR REPLACE FUNCTION public._prefill_member(p_room uuid, p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
          e := e + r.playtime_min;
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
end $function$
;
CREATE OR REPLACE FUNCTION public.create_room(p_name text, p_game text, p_playtime integer, p_start date, p_end date, p_min integer, p_capacity integer, p_pref_start integer DEFAULT 1140, p_pref_end integer DEFAULT 1440, p_use_time boolean DEFAULT true)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$
;
CREATE OR REPLACE FUNCTION public.guest_access(p_code text, p_action text, p_secret text, p_name text, p_slots jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$
;
CREATE OR REPLACE FUNCTION public.room_busy(p_room uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$
;
CREATE OR REPLACE FUNCTION public.submit_room_times(p_room uuid, p_slots jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  me uuid := auth.uid();
  submitted timestamptz;
  r public.rooms;
  slot record;
begin
  select submitted_at into submitted from public.room_members
    where room_id = p_room and user_id = me for update;
  if not found then raise exception 'not a member'; end if;
  if submitted is not null then return; end if;

  select * into r from public.rooms where id = p_room;
  if not found or r.confirmed_date is not null or r.ended_at is not null then
    raise exception '이미 확정되거나 종료된 모임이에요';
  end if;
  if jsonb_typeof(p_slots) is distinct from 'array' or jsonb_array_length(p_slots) not between 1 and 800 then
    raise exception '가능 시간을 선택해 주세요';
  end if;

  delete from public.availability where room_id = p_room and user_id = me;
  for slot in select * from jsonb_to_recordset(p_slots) as t(date date, start_min int, end_min int) loop
    if slot.date not between r.range_start and r.range_end + 1
       or slot.start_min < 0 or slot.end_min > 1440 or slot.start_min >= slot.end_min
       or slot.start_min % 30 <> 0 or slot.end_min % 30 <> 0 then
      raise exception '가능 시간 범위를 확인해 주세요';
    end if;
    insert into public.availability(room_id, user_id, date, start_min, end_min)
      values(p_room, me, slot.date, slot.start_min, slot.end_min);
  end loop;
  perform public.register_room(p_room);
end $function$
;
revoke all on function public.create_room(text,text,int,date,date,int,int,int,int,boolean) from public, anon;
grant execute on function public.create_room(text,text,int,date,date,int,int,int,int,boolean) to authenticated;
