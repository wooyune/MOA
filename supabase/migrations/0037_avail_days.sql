-- 모임 가능일(온라인·오프라인) + 응답 보호 + 개인 일정 자동 반영
-- 원칙: 방 계산은 방 안에 저장된 값(availability + response_days)만 본다. 실시간으로 빼는 것은 개인 일정과 확정 모임뿐.

alter table public.rooms add column meet_mode text check (meet_mode in ('online','offline'));
alter table public.user_settings add column routine_offline jsonb;
alter table public.user_settings add column apply_events boolean not null default true;   -- 개인 일정 자동 반영
alter table public.room_members add column linked_at timestamptz;                         -- null = 홈을 따라가지 않는(보호되는) 응답
alter table public.room_members add column apply_events boolean not null default true;    -- 이 응답에 적용 중인 값

create table public.avail_days (            -- 홈에서 방식별로 직접 정한 날
  user_id uuid not null references public.profiles on delete cascade,
  date date not null,
  mode text not null check (mode in ('online','offline')),
  kind text not null check (kind in ('off','all','time')),
  start_min int, end_min int,
  keep jsonb not null default '[]',         -- 가능한 시간으로 포함한 일정 [{id,date,s,e}]
  primary key (user_id, date, mode),
  check (case when kind = 'time' then start_min is not null and end_min is not null and start_min between 0 and 1410
      and end_min > start_min and end_min <= 2880 and start_min % 30 = 0 and end_min % 30 = 0
    else start_min is null and end_min is null end)
);
create table public.response_days (         -- 응답의 날짜별 상태. 줄이 없으면 평범한 날
  room_id uuid not null, user_id uuid not null, date date not null,
  pinned boolean not null default false,    -- 이 방에서 직접 고친 날
  state text not null default 'open' check (state in ('open','off','unset')),
  keep jsonb not null default '[]',
  apply_events boolean not null default true, -- pinned일 때만 봄: 고칠 때의 자동 반영 값
  primary key (room_id, user_id, date),
  foreign key (room_id, user_id) references public.room_members (room_id, user_id) on delete cascade
);
create table public.avail_changes (         -- 되돌리기용. 하루 지나면 지움
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  days date[] not null, rooms uuid[] not null, home boolean not null,
  before jsonb not null, after jsonb
);
alter table public.avail_days enable row level security;
alter table public.response_days enable row level security;
alter table public.avail_changes enable row level security;
create policy "avail_days 내 것 읽기" on public.avail_days for select to authenticated using (user_id = (select auth.uid()));
create policy "response_days 내 것 읽기" on public.response_days for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.avail_days, public.response_days, public.avail_changes from anon, authenticated;
grant select on public.avail_days, public.response_days to authenticated;

-- 방의 방식. 미정이면 온라인 값을 씀
create function public._room_mode(r public.rooms) returns text language sql immutable set search_path = '' as $$ select coalesce(r.meet_mode, 'online') $$;

-- 홈 값 한 날: 방식별 직접 설정 → 전체 불가능(day_offs) → 평소 시작 시간 → 아직 안 정함
create function public._home_day(p_user uuid, p_date date, p_mode text, p_play int)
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

-- 전날 밤에서 넘어온 새벽 줄(예전 저장 방식)을 전날 줄로 옮김. 그날을 바꿔도 전날 결과가 그대로이게
create function public._own_dawn(p_room uuid, p_user uuid, p_date date, p_play int) returns void language plpgsql set search_path = '' as $$
declare spill int;
begin
  select max(least(end_min, p_play - 30)) into spill from public.availability
    where room_id = p_room and user_id = p_user and date = p_date and kind = 'free' and start_min = 0;
  if spill > 0 then
    update public.availability set end_min = 1440 + spill
      where room_id = p_room and user_id = p_user and date = p_date - 1 and kind = 'free' and end_min = 1440;
  end if;
end $$;

-- 응답의 하루를 정한 값으로 씀
create function public._put_day(r public.rooms, p_user uuid, p_date date, p_state text, p_s int, p_e int, p_keep jsonb, p_pin boolean, p_apply boolean)
returns void language plpgsql set search_path = '' as $$
begin
  if p_state <> 'off' and p_date between r.range_start and r.range_end then
    perform public._own_dawn(r.id, p_user, p_date, r.playtime_min);
    delete from public.availability where room_id = r.id and user_id = p_user and date = p_date;
    if p_s is not null and p_state = 'open' then  -- 가능은 그날 23:30까지 언제 시작해도 되게 플레이타임만큼 늘림
      insert into public.availability (room_id, user_id, date, start_min, end_min) values (r.id, p_user, p_date, p_s, p_e);
    end if;
  end if;  -- 불가능은 원래 시간을 남겨 둠 (풀면 그대로 돌아옴)
  if p_pin or p_state <> 'open' or p_keep <> '[]'::jsonb then
    insert into public.response_days values (r.id, p_user, p_date, p_pin, p_state, p_keep, p_apply)
      on conflict (room_id, user_id, date) do update set pinned = excluded.pinned, state = excluded.state, keep = excluded.keep, apply_events = excluded.apply_events;
  else delete from public.response_days where room_id = r.id and user_id = p_user and date = p_date; end if;
end $$;

-- 홈을 따라가는 응답을 홈 값으로 다시 계산. 방에서 고친 날은 건너뜀. 몇 번을 불러도 결과가 같음
create function public._sync_home(p_user uuid, p_days date[] default null, p_room uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; d date; h record;
begin
  if not exists (select 1 from public.profiles where id = p_user) then return; end if;  -- 탈퇴 중
  update public.room_members m set apply_events = s.apply_events from public.user_settings s, public.rooms x
    where m.user_id = p_user and s.user_id = p_user and x.id = m.room_id and x.confirmed_date is null and x.ended_at is null
      and m.linked_at is not null and m.apply_events <> s.apply_events;
  for r in select x.* from public.rooms x join public.room_members m on m.room_id = x.id
    where m.user_id = p_user and m.linked_at is not null and x.confirmed_date is null and x.ended_at is null
      and (p_room is null or x.id = p_room) order by x.id loop
    for d in select g::date from generate_series(greatest(r.range_start - 1, public.kst_today() - 1), r.range_end + 1, interval '1 day') g
      where (p_days is null or g::date = any(p_days))
        and not exists (select 1 from public.response_days t where t.room_id = r.id and t.user_id = p_user and t.date = g::date and t.pinned) loop
      select * into h from public._home_day(p_user, d, public._room_mode(r), r.playtime_min);
      perform public._put_day(r, p_user, d, h.state, h.s, h.e, h.keep, false, true);
    end loop;
  end loop;
end $$;

-- 한 사람의 안 되는 시간. 무시하기로 한 개인 일정은 여기서 미리 빼서, 옛 화면과 게스트 화면도 같은 결과가 나옴
create function public._busy_of(p_room uuid, p_user uuid) returns jsonb language sql stable set search_path = '' as $$
  with r as (select * from public.rooms where id = p_room),
  m as (select * from public.room_members where room_id = p_room and user_id = p_user),
  ev as (
    select e.*, coalesce(cardinality(e.repeat_days), 0) > 0 as rep,
      case when e.kind = 'meeting' or e.scope_room_id is not null then '{}'::date[] else array(
        select d::date from r, m, generate_series(greatest(e.date, r.range_start - 1), least(case when coalesce(cardinality(e.repeat_days), 0) > 0
            then coalesce(e.repeat_until, r.range_end + 1) else e.date end, r.range_end + 1), interval '1 day') d
          left join public.response_days t on t.room_id = p_room and t.user_id = p_user and t.date = d::date
          where not (case when t.pinned then t.apply_events else m.apply_events end)
             or t.keep @> jsonb_build_array(jsonb_build_object('id', e.id, 'date', d::date, 's', e.start_min, 'e', e.end_min))) end as skip
    from public.events e, r
    where e.user_id = p_user and (e.scope_room_id is null or e.scope_room_id = p_room) and e.meeting_room_id is distinct from p_room
      and (not e.all_day or e.blocks_day) and e.date <= r.range_end + 1
      and (coalesce(cardinality(e.repeat_days), 0) > 0 or e.date >= r.range_start - 1)
  )
  select jsonb_build_object('user_id', p_user,
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'date', date, 'start_min', start_min, 'end_min', end_min,
        'repeat_days', repeat_days, 'repeat_until', repeat_until, 'exceptions', case when rep then exceptions || skip else exceptions end) order by date, id)
      from ev where rep or not (date = any(skip))), '[]'),
    'day_offs', coalesce((select jsonb_agg(date order by date) from public.response_days, r where room_id = p_room and user_id = p_user and state = 'off'
      and date between r.range_start - 1 and r.range_end + 1), '[]'),
    'unset', coalesce((select jsonb_agg(date order by date) from public.response_days where room_id = p_room and user_id = p_user and state = 'unset'), '[]'))
$$;
create or replace function public.room_busy(p_room uuid) returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_room) then raise exception 'not a member'; end if;
  return (select coalesce(json_agg(_busy_of(p_room, m.user_id)), '[]'::json) from room_members m
    where m.room_id = p_room and (m.submitted_at is not null or m.user_id = auth.uid()));
end $$;

-- 게스트 화면도 같은 계산을 씀 (0036 정의에서 busy 부분만 바꿈)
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
    'busy',(select coalesce(jsonb_agg(public._busy_of(r.id,m.user_id)),'[]')
      from public.room_members m where m.room_id=r.id and m.submitted_at is not null));
end $$;

-- 되돌리기용 사진: 홈 값과 보호된 응답의 해당 날짜
create function public._snap(p_user uuid, p_days date[], p_rooms uuid[], p_home boolean) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'avail', case when p_home then coalesce((select jsonb_agg(to_jsonb(a) order by date, mode) from public.avail_days a where user_id = p_user and date = any(p_days)), '[]') end,
    'offs', case when p_home then coalesce((select jsonb_agg(date order by date) from public.day_offs where user_id = p_user and date = any(p_days)), '[]') end,
    'resp', coalesce((select jsonb_agg(to_jsonb(t) order by room_id, date) from public.response_days t where user_id = p_user and room_id = any(p_rooms) and date = any(p_days)), '[]'),
    'rows', coalesce((select jsonb_agg(to_jsonb(v) - 'id' order by room_id, date, start_min, end_min, kind) from (select * from public.availability
      where user_id = p_user and room_id = any(p_rooms) and (date = any(p_days) or date + 1 = any(p_days))) v), '[]'))
$$;

-- 포함할 일정: 화면에서 본 것과 지금 DB가 같을 때만 받음
create function public._check_keep(p_user uuid, p_keep jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare k record; out jsonb := '[]';
begin
  for k in select * from jsonb_to_recordset(coalesce(p_keep, '[]')) t(id uuid, date date, s int, e int) loop
    perform 1 from public.events v where v.id = k.id and v.user_id = p_user and v.kind = 'personal' and v.start_min = k.s and v.end_min = k.e
      and case when coalesce(cardinality(v.repeat_days), 0) = 0 then v.date = k.date else k.date >= v.date and k.date <= coalesce(v.repeat_until, k.date)
        and extract(dow from k.date)::int = any(v.repeat_days) and not k.date = any(v.exceptions) end;
    if not found then raise exception '그사이 일정이 바뀌었어요. 다시 확인해 주세요'; end if;
    out := out || jsonb_build_array(jsonb_build_object('id', k.id, 'date', k.date, 's', k.s, 'e', k.e));
  end loop;
  return out;
end $$;
create function public._check_days(p_days date[], p_kind text, p_s int, p_e int) returns date[] language plpgsql stable set search_path = '' as $$
begin
  if coalesce(cardinality(p_days), 0) not between 1 and 400 or array_position(p_days, null) is not null
     or exists (select 1 from unnest(p_days) d where d < public.kst_today()) then raise exception '날짜를 확인해 주세요'; end if;
  if p_kind = 'time' and (p_s is null or p_e is null or p_s not between 0 and 1410 or p_e <= p_s or p_e > 2880 or p_s % 30 <> 0 or p_e % 30 <> 0) then
    raise exception '시간을 확인해 주세요'; end if;
  return array(select distinct d from unnest(p_days) d order by d);
end $$;

-- 홈에서 하루 또는 여러 날 바꾸기. p_kind = base면 기본 설정으로 복원
create function public.set_home_days(p_days date[], p_mode text, p_kind text, p_start int default null, p_end int default null,
  p_keep jsonb default '[]') returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); ds date[]; k jsonb; cid uuid; md text;
begin
  if me is null or p_mode not in ('online','offline','both') or p_kind not in ('all','time','off','base') then raise exception 'bad request'; end if;
  ds := public._check_days(p_days, p_kind, p_start, p_end);
  perform 1 from public.user_settings where user_id = me for update;       -- 내 다른 기기와 순서대로
  k := case when p_kind in ('all','time') then public._check_keep(me, p_keep) else '[]' end;
  insert into public.avail_changes (user_id, days, rooms, home, before) values (me, ds, '{}', true, public._snap(me, ds, '{}', true)) returning id into cid;
  perform set_config('moa.rpc', '1', true);
  -- 한 방식만 바꾸면 "전체 불가능"을 다른 방식의 불가능으로 남겨 둠
  if p_mode <> 'both' then
    insert into public.avail_days (user_id, date, mode, kind) select me, o.date, case p_mode when 'online' then 'offline' else 'online' end, 'off'
      from public.day_offs o where o.user_id = me and o.date = any(ds) on conflict do nothing;
  end if;
  delete from public.day_offs where user_id = me and date = any(ds);
  delete from public.avail_days where user_id = me and date = any(ds) and (p_mode = 'both' or mode = p_mode);
  if p_mode = 'both' and p_kind = 'off' then insert into public.day_offs (user_id, date) select me, unnest(ds);
  elsif p_kind <> 'base' then
    foreach md in array case p_mode when 'both' then array['online','offline'] else array[p_mode] end loop
      insert into public.avail_days select me, x, md, p_kind, case when p_kind = 'time' then p_start end, case when p_kind = 'time' then p_end end,
        coalesce((select jsonb_agg(z) from jsonb_array_elements(k) z where (z->>'date')::date = x or (z->>'date')::date = x + 1 or (z->>'date')::date = x - 1), '[]') from unnest(ds) x;
    end loop;
  end if;
  perform public._sync_home(me, ds);
  perform set_config('moa.rpc', '', true);
  update public.avail_changes set after = public._snap(me, ds, '{}', true) where id = cid;
  return cid;
end $$;

-- 이번 변경만 반영: 홈을 따라가지 않는 응답 가운데 고른 방에, 고른 날짜의 지금 홈 값을 한 번 적음. 여러 방도 한 번에
create function public.apply_home_days(p_days date[], p_rooms uuid[]) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); ds date[]; cid uuid; d date; r public.rooms; h record; had text;
begin
  ds := public._check_days(p_days, 'base', null, null);
  perform 1 from public.user_settings where user_id = me for update;
  p_rooms := array(select x.id from public.rooms x join public.room_members m on m.room_id = x.id where x.id = any(p_rooms) and m.user_id = me
    and m.submitted_at is not null and m.linked_at is null and x.confirmed_date is null and x.ended_at is null order by x.id);
  perform 1 from public.rooms where id = any(p_rooms) order by id for update;
  insert into public.avail_changes (user_id, days, rooms, home, before) values (me, ds, p_rooms, false, public._snap(me, ds, p_rooms, false)) returning id into cid;
  for r in select * from public.rooms where id = any(p_rooms) loop
    foreach d in array ds loop
      continue when d not between r.range_start - 1 and r.range_end + 1
        or exists (select 1 from public.response_days t where t.room_id = r.id and t.user_id = me and t.date = d and t.pinned);
      select state into had from public.response_days where room_id = r.id and user_id = me and date = d;
      if had = 'off' and not exists (select 1 from public.day_offs o where o.user_id = me and o.date = d)
        and not exists (select 1 from public.avail_days a where a.user_id = me and a.date = d and a.mode = public._room_mode(r)) then   -- 불가능을 풀면 이 응답에 원래 있던 시간으로
        delete from public.response_days where room_id = r.id and user_id = me and date = d;
      else
        select * into h from public._home_day(me, d, public._room_mode(r), r.playtime_min);
        perform public._put_day(r, me, d, h.state, h.s, h.e, h.keep, false, true);
      end if;
    end loop;
  end loop;
  perform public._touch_response(me, p_rooms);
  update public.avail_changes set after = public._snap(me, ds, p_rooms, false) where id = cid;
  return cid;
end $$;


-- 불가능만 바뀌면 availability 줄이 안 바뀌어서, 방을 보고 있는 다른 멤버의 화면에 소식이 가도록 내 멤버 줄을 같은 값으로 한 번 씀
create function public._touch_response(p_user uuid, p_rooms uuid[]) returns void language sql set search_path = '' as $$
  update public.room_members set prefilled = prefilled where user_id = p_user and room_id = any(p_rooms) $$;

-- 모임방에서 고치기: 그 방만, 고친 날로 표시
create function public.save_room_days(p_room uuid, p_days date[], p_kind text, p_start int default null, p_end int default null, p_keep jsonb default '[]')
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); ds date[]; k jsonb; cid uuid; r public.rooms; d date; ap boolean;
begin
  if p_kind not in ('all','time','off') then raise exception 'bad request'; end if;
  ds := public._check_days(p_days, p_kind, p_start, p_end);
  select apply_events into ap from public.user_settings where user_id = me for update;
  select x.* into r from public.rooms x join public.room_members m on m.room_id = x.id where x.id = p_room and m.user_id = me and m.submitted_at is not null for update of x;
  if r.id is null then raise exception 'not a member'; end if;
  if r.confirmed_date is not null or r.ended_at is not null then raise exception '이미 확정되거나 종료된 모임이에요'; end if;
  if exists (select 1 from unnest(ds) x where x not between r.range_start and r.range_end) then raise exception '날짜를 확인해 주세요'; end if;
  k := public._check_keep(me, p_keep);
  insert into public.avail_changes (user_id, days, rooms, home, before) values (me, ds, array[p_room], false, public._snap(me, ds, array[p_room], false)) returning id into cid;
  foreach d in array ds loop
    perform public._put_day(r, me, d, case p_kind when 'off' then 'off' else 'open' end, case p_kind when 'all' then 0 else p_start end,
      case p_kind when 'all' then 1410 + r.playtime_min else p_end end,
      coalesce((select jsonb_agg(z) from jsonb_array_elements(k) z where abs((z->>'date')::date - d) <= 1), '[]'), true, ap);
  end loop;
  perform public._touch_response(me, array[p_room]);
  update public.avail_changes set after = public._snap(me, ds, array[p_room], false) where id = cid;
  return cid;
end $$;

-- 추천 후보 [안 돼요]: 그 시작 시간부터 플레이타임만큼만 이 방에서 뺌. 나머지 시간은 그대로
create function public.decline_room_time(p_room uuid, p_date date, p_start int) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); ds date[] := array[p_date - 1, p_date, p_date + 1]; cid uuid; r public.rooms; v public.availability; a int; b int; o int;
begin
  perform 1 from public.user_settings where user_id = me for update;
  select x.* into r from public.rooms x join public.room_members m on m.room_id = x.id where x.id = p_room and m.user_id = me and m.submitted_at is not null for update of x;
  if r.id is null then raise exception 'not a member'; end if;
  if r.confirmed_date is not null or r.ended_at is not null then raise exception '이미 확정되거나 종료된 모임이에요'; end if;
  if p_date is null or p_start is null or p_date not between greatest(r.range_start, public.kst_today()) and r.range_end or p_start not between 0 and 1410 or p_start % 30 <> 0 then
    raise exception '날짜를 확인해 주세요'; end if;
  insert into public.avail_changes (user_id, days, rooms, home, before) values (me, ds, array[p_room], false, public._snap(me, ds, array[p_room], false)) returning id into cid;
  for v in select * from public.availability where room_id = p_room and user_id = me and date = any(ds) order by id loop
    o := (v.date - p_date) * 1440; a := greatest(v.start_min + o, p_start); b := least(v.end_min + o, p_start + r.playtime_min);
    continue when b <= a;
    delete from public.availability where id = v.id;
    insert into public.availability (room_id, user_id, date, start_min, end_min, kind)
      select p_room, me, v.date, x, y, v.kind from (values (v.start_min, a - o), (b - o, v.end_min)) t(x, y) where y > x and x < 1440;
    insert into public.response_days (room_id, user_id, date, pinned, apply_events) select p_room, me, v.date, true, m.apply_events from public.room_members m where m.room_id = p_room and m.user_id = me
      on conflict (room_id, user_id, date) do update set apply_events = case when public.response_days.pinned then public.response_days.apply_events else excluded.apply_events end, pinned = true;
  end loop;
  perform public._touch_response(me, array[p_room]);
  update public.avail_changes set after = public._snap(me, ds, array[p_room], false) where id = cid;
  return cid;
end $$;

-- 홈 기준으로 되돌리기. 날짜를 주면 그 날만, null이면 응답 전체를 다시 연결(방에서 고친 날은 p_pinned일 때만)
create function public.restore_room_days(p_room uuid, p_days date[] default null, p_pinned boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); cid uuid; r public.rooms; mem public.room_members; d date; h record; ds date[];
begin
  perform 1 from public.user_settings where user_id = me for update;
  select x.* into r from public.rooms x where x.id = p_room and x.confirmed_date is null and x.ended_at is null for update;
  select * into mem from public.room_members where room_id = p_room and user_id = me and submitted_at is not null;
  if r.id is null or mem.user_id is null then raise exception 'not a member'; end if;
  if p_days is null then
    if not public._has_home(me, r) then raise exception '먼저 모임 가능일을 정해 주세요'; end if;
    if p_pinned then delete from public.response_days where room_id = p_room and user_id = me; end if;
    -- 새벽 줄까지 정리: 고친 날의 시간만 남기고 비움
    delete from public.availability a where room_id = p_room and user_id = me and date >= public.kst_today() and not exists (select 1 from public.response_days t
      where t.room_id = p_room and t.user_id = me and t.date = a.date and t.pinned);
    update public.room_members set linked_at = now() where room_id = p_room and user_id = me;
    perform public._sync_home(me, null, p_room);
    return null;
  end if;
  ds := public._check_days(p_days, 'base', null, null);
  insert into public.avail_changes (user_id, days, rooms, home, before) values (me, ds, array[p_room], false, public._snap(me, ds, array[p_room], false)) returning id into cid;
  foreach d in array ds loop
    select * into h from public._home_day(me, d, public._room_mode(r), r.playtime_min);
    perform public._put_day(r, me, d, h.state, h.s, h.e, h.keep, false, true);
  end loop;
  perform public._touch_response(me, array[p_room]);
  update public.avail_changes set after = public._snap(me, ds, array[p_room], false) where id = cid;
  return cid;
end $$;

-- 되돌리기: 내가 바꾼 직후 그대로일 때만. 하나라도 달라졌으면 아무것도 바꾸지 않음
create function public.undo_avail_change(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.avail_changes;
begin
  perform 1 from public.user_settings where user_id = me for update;
  select * into c from public.avail_changes where id = p_id and user_id = me for update;
  if c.id is null then raise exception '되돌릴 수 없어요'; end if;
  perform 1 from public.rooms where id = any(c.rooms) order by id for update;
  if exists (select 1 from public.rooms where id = any(c.rooms) and (confirmed_date is not null or ended_at is not null))
     or public._snap(me, c.days, c.rooms, c.home) is distinct from c.after then
    raise exception '그 뒤에 다시 바뀐 날짜가 있어서 되돌리지 않았어요'; end if;
  perform set_config('moa.rpc', '1', true);
  if c.home then
    delete from public.avail_days where user_id = me and date = any(c.days);
    delete from public.day_offs where user_id = me and date = any(c.days);
    insert into public.avail_days select * from jsonb_populate_recordset(null::public.avail_days, c.before->'avail');
    insert into public.day_offs (user_id, date) select me, x::date from jsonb_array_elements_text(c.before->'offs') x;
  end if;
  delete from public.response_days where user_id = me and room_id = any(c.rooms) and date = any(c.days);
  delete from public.availability where user_id = me and room_id = any(c.rooms) and (date = any(c.days) or date + 1 = any(c.days));
  insert into public.response_days select * from jsonb_populate_recordset(null::public.response_days, c.before->'resp');
  insert into public.availability (room_id, user_id, date, start_min, end_min, kind)
    select room_id, user_id, date, start_min, end_min, kind from jsonb_populate_recordset(null::public.availability, c.before->'rows');
  perform public._sync_home(me, c.days);
  perform set_config('moa.rpc', '', true);
  perform public._touch_response(me, c.rooms);
  delete from public.avail_changes where id = p_id;
end $$;

-- 제출: 그 방식의 평소 시간이나 날짜 설정이 하나라도 있을 때만. 정하지 않은 날은 unset으로 남음
create function public._has_home(p_user uuid, r public.rooms) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.user_settings s where s.user_id = p_user and jsonb_typeof(case public._room_mode(r) when 'online' then routine else routine_offline end) = 'array'
      and case public._room_mode(r) when 'online' then routine else routine_offline end <> '[]'::jsonb)
    or exists (select 1 from public.avail_days a where a.user_id = p_user and a.mode = public._room_mode(r) and a.kind <> 'off'
      and a.date between greatest(r.range_start, public.kst_today()) and r.range_end)
$$;
create or replace function public._prefill_member(p_room uuid, p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  select * into r from public.rooms where id = p_room;
  if r.id is null then return; end if;
  if r.confirmed_date is null and not exists (select 1 from public.availability where room_id = p_room and user_id = p_user) then
    if not public._has_home(p_user, r) then raise exception '먼저 모임 가능일을 정하거나 이번 모임에서만 입력해 주세요'; end if;
    update public.room_members m set linked_at = now(), apply_events = s.apply_events from public.user_settings s
      where m.room_id = p_room and m.user_id = p_user and s.user_id = p_user;
    perform public._sync_home(p_user, null, p_room);
  end if;
  -- 이번 모임에서만 직접 입력해 낸 응답: 홈을 따라가지 않지만, 지금의 자동 반영 값과 홈에서 불가능으로 정한 날은 한 번 적어 둠
  if exists (select 1 from public.room_members where room_id = p_room and user_id = p_user and submitted_at is null and linked_at is null) then
    update public.room_members m set apply_events = s.apply_events from public.user_settings s where m.room_id = p_room and m.user_id = p_user and s.user_id = p_user;
    insert into public.response_days (room_id, user_id, date, state) select p_room, p_user, g::date, 'off'
      from generate_series(r.range_start - 1, r.range_end + 1, interval '1 day') g, public._home_day(p_user, g::date, public._room_mode(r), r.playtime_min) h where h.state = 'off'
      on conflict do nothing;
  end if;
  update public.room_members set prefilled = true, submitted_at = coalesce(submitted_at, now()), join_prompt = false where room_id = p_room and user_id = p_user;
end $$;
-- 방장 자동 제출도 그 방식의 설정이 있을 때만
drop function public.create_room(text,text,int,date,date,int,int,int,int,boolean);
create or replace function public.create_room(p_name text, p_game text, p_playtime int, p_start date, p_end date, p_min int, p_capacity int,
  p_pref_start int default 1140, p_pref_end int default 1440, p_use_time boolean default true, p_meet_mode text default null) returns uuid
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
  insert into rooms (name, game, playtime_min, range_start, range_end, min_members, host_id, capacity, pref_start, pref_end, use_time, meet_mode)
  values (p_name, p_game, p_playtime, p_start, p_end, p_min, auth.uid(), p_capacity, p_pref_start, p_pref_end, coalesce(p_use_time, true), p_meet_mode)
  returning id into rid;
  insert into room_members (room_id, user_id, seen_at) values (rid, auth.uid(), now());
  -- 루틴이 없는 방장도 참여자처럼 방에서 직접 제출한다.
  -- 날짜 몇 개만 정한 방장은 멤버처럼 방에서 고르고 제출함
  if exists (select 1 from user_settings where user_id = auth.uid()
             and jsonb_typeof(case when p_meet_mode = 'offline' then routine_offline else routine end) = 'array'
             and case when p_meet_mode = 'offline' then routine_offline else routine end <> '[]'::jsonb) then
    perform _prefill_member(rid, auth.uid());
  end if;
  return rid;
end $$;
revoke all on function public.create_room(text,text,int,date,date,int,int,int,int,boolean,text) from public, anon;
grant execute on function public.create_room(text,text,int,date,date,int,int,int,int,boolean,text) to authenticated;
-- 직접 입력 제출은 availability 직접 쓰기를 막아도 되게 정의자 권한으로 (멤버 확인은 함수 안에 있음)
alter function public.submit_room_times(uuid, jsonb) security definer;

-- 방식 정하기: 이미 낸 응답은 그대로. 기준이 달라지면 연결만 끊어 보호
create function public.set_room_mode(p_room uuid, p_mode text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  if p_mode is null or p_mode not in ('online','offline') then raise exception 'bad request'; end if;
  select * into r from public.rooms where id = p_room and host_id = auth.uid() and confirmed_date is null and ended_at is null for update;
  if r.id is null then raise exception '방장만 확정 전에 바꿀 수 있어요'; end if;
  if r.meet_mode is not null and exists (select 1 from public.room_members where room_id = p_room and submitted_at is not null and user_id <> r.host_id) then
    raise exception '이미 응답한 멤버가 있어서 바꿀 수 없어요'; end if;
  if public._room_mode(r) <> p_mode then update public.room_members set linked_at = null where room_id = p_room; end if;
  update public.rooms set meet_mode = p_mode where id = p_room;
end $$;

-- 자동 반영 설정을 바꾸기 전 미리보기: 방마다 결과가 달라질 수 있는 날 수 (저장하지 않음)
create function public.preview_apply_events() returns table (room_id uuid, name text, follows boolean, days int, pinned int)
language sql stable security definer set search_path = '' as $$
  select r.id, r.name, m.linked_at is not null,
    (select count(distinct a.date)::int from public.availability a join public.events e on e.user_id = a.user_id and e.kind = 'personal' and e.scope_room_id is null and (not e.all_day or e.blocks_day)
      cross join generate_series(-1, 1) z
      where a.room_id = r.id and a.user_id = m.user_id and a.date >= public.kst_today() and m.linked_at is not null
        and case when coalesce(cardinality(e.repeat_days), 0) = 0 then e.date = a.date + z else a.date + z >= e.date and a.date + z <= coalesce(e.repeat_until, a.date + z)
          and extract(dow from a.date + z)::int = any(e.repeat_days) and not a.date + z = any(e.exceptions) end
        and e.start_min + z * 1440 < a.end_min and e.end_min + z * 1440 > a.start_min
        and not exists (select 1 from public.response_days t where t.room_id = r.id and t.user_id = a.user_id and t.date = a.date and (t.pinned or t.state = 'off'
          or t.keep @> jsonb_build_array(jsonb_build_object('id', e.id, 'date', a.date + z, 's', e.start_min, 'e', e.end_min))))),
    (select count(*)::int from public.response_days t where t.room_id = r.id and t.user_id = m.user_id and t.pinned)
  from public.rooms r join public.room_members m on m.room_id = r.id
  where m.user_id = auth.uid() and m.submitted_at is not null and r.confirmed_date is null and r.ended_at is null order by r.created_at
$$;

-- 평소 시간·자동 반영·플레이타임이 바뀌면 따라가는 응답만 다시 계산 (어느 버전 화면에서 바꿔도 같음)
create function public._settings_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform public._sync_home(new.user_id); return null; end $$;
create trigger settings_sync after update of routine, routine_offline, apply_events on public.user_settings for each row
  when (old.routine is distinct from new.routine or old.routine_offline is distinct from new.routine_offline or old.apply_events <> new.apply_events) execute function public._settings_changed();
create function public._playtime_changed() returns trigger language plpgsql security definer set search_path = '' as $$
declare u uuid; begin for u in select user_id from public.room_members where room_id = new.id and linked_at is not null loop perform public._sync_home(u, null, new.id); end loop; return null; end $$;
-- 다시 협의로 열린 방도 그사이 바뀐 홈 값을 받음
create trigger rooms_sync after update of playtime_min, confirmed_date on public.rooms for each row
  when (old.playtime_min <> new.playtime_min or (old.confirmed_date is not null and new.confirmed_date is null)) execute function public._playtime_changed();

-- 옛 화면이 day_offs를 직접 쓸 때: 옛 화면이 약속한 대로(모든 방에 바로) 동작. 방에서 고친 날은 유지
create function public._old_day_off() returns trigger language plpgsql security definer set search_path = '' as $$
declare u uuid := coalesce(new.user_id, old.user_id); d date := coalesce(new.date, old.date);
begin
  if current_setting('moa.rpc', true) = '1' or not exists (select 1 from public.profiles where id = u) then return null; end if;
  if tg_op = 'INSERT' then
    delete from public.avail_days where user_id = u and date = d;
    insert into public.response_days (room_id, user_id, date, state) select m.room_id, u, d, 'off' from public.room_members m join public.rooms r on r.id = m.room_id
      where m.user_id = u and m.submitted_at is not null and m.linked_at is null and r.confirmed_date is null and r.ended_at is null and d between r.range_start - 1 and r.range_end + 1
      on conflict (room_id, user_id, date) do update set state = 'off' where not public.response_days.pinned;
  else
    delete from public.response_days t using public.room_members m where m.room_id = t.room_id and m.user_id = u and m.linked_at is null
      and t.user_id = u and t.date = d and t.state = 'off' and not t.pinned;
  end if;
  perform public._sync_home(u, array[d]);
  return null;
end $$;
create trigger day_offs_old after insert or delete on public.day_offs for each row execute function public._old_day_off();

-- 옛 화면이 availability를 통째로 지우고 다시 쓰는 것을 막음. 지우기 전에 오류가 나서 응답이 그대로 남음
create function public._block_old_write() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated','anon')
     and public._old_writes_blocked() then raise exception '새 버전이 나왔어요. 앱을 닫았다가 다시 열어 주세요' using errcode = 'P0426'; end if;
  return null;
end $$;
create function public._old_writes_blocked() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select value = 'on' from public.app_config where key = 'block_old_writes'), false) $$;
create trigger availability_guard before insert or update or delete on public.availability for each statement execute function public._block_old_write();

-- 개편 순간의 고정: 이미 낸 응답에서 지금 빠지고 있는 불가능 날짜를 그대로 적어 둠
-- 0036에서 "내 일정이 있어도 넣기"로 정한 날(kind=start, 0~24시)은 직접 고친 날로 먼저 옮겨 적음
insert into public.response_days (room_id, user_id, date, pinned, apply_events)
  select distinct a.room_id, a.user_id, a.date, true, false from public.availability a join public.room_members m using (room_id, user_id)
  where a.kind = 'start' and a.start_min = 0 and a.end_min = 1440;
insert into public.response_days (room_id, user_id, date, state)
  select m.room_id, m.user_id, o.date, 'off' from public.room_members m join public.rooms r on r.id = m.room_id join public.day_offs o on o.user_id = m.user_id
  where m.submitted_at is not null and r.ended_at is null and o.date between r.range_start - 1 and r.range_end + 1
  on conflict do nothing;

do $$ declare f text; begin
  foreach f in array array['_room_mode(public.rooms)','_home_day(uuid,date,text,int)','_own_dawn(uuid,uuid,date,int)','_put_day(public.rooms,uuid,date,text,int,int,jsonb,boolean,boolean)',
    '_sync_home(uuid,date[],uuid)','_busy_of(uuid,uuid)','_snap(uuid,date[],uuid[],boolean)','_touch_response(uuid,uuid[])','_check_keep(uuid,jsonb)','_check_days(date[],text,int,int)','_has_home(uuid,public.rooms)',
    '_settings_changed()','_playtime_changed()','_old_day_off()','_block_old_write()'] loop execute 'revoke all on function public.'||f||' from public, anon, authenticated'; end loop;
  foreach f in array array['set_home_days(date[],text,text,int,int,jsonb)','apply_home_days(date[],uuid[])','save_room_days(uuid,date[],text,int,int,jsonb)','decline_room_time(uuid,date,int)','restore_room_days(uuid,date[],boolean)',
    'undo_avail_change(uuid)','set_room_mode(uuid,text)','preview_apply_events()','_old_writes_blocked()'] loop
    execute 'revoke all on function public.'||f||' from public, anon'; execute 'grant execute on function public.'||f||' to authenticated'; end loop;
end $$;
