-- 기존 방은 비회원 참여를 허용하지 않는다. 방장이 초대 화면에서 켠 방만 받는다.
alter table public.rooms add column allow_guests boolean not null default false;
create table public.room_guests (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  nickname text not null check (length(nickname) between 1 and 16),
  joined_at timestamptz not null default now(),
  submitted_at timestamptz,
  slots jsonb not null default '[]'
);
create unique index room_guest_names on public.room_guests(room_id,lower(nickname));
alter table public.room_guests enable row level security;
revoke all on public.room_guests from public,anon,authenticated;
grant select on public.room_guests to authenticated;
create policy room_guests_members on public.room_guests for select to authenticated
 using(public.is_member(room_id));
alter publication supabase_realtime add table public.room_guests;

-- 절대 공개 API나 실시간 채널에 넣지 않는 인증값. 방을 지우면 FK로 함께 사라진다.
create schema guest_private;
revoke all on schema guest_private from public,anon,authenticated;
create table guest_private.sessions (
  guest uuid primary key references public.room_guests on delete cascade,
  browser_hash bytea not null,
  recovery_hash bytea not null
);
alter table guest_private.sessions enable row level security;
revoke all on guest_private.sessions from public,anon,authenticated;

create function public.manage_guests(p_room uuid,p_allow boolean,p_remove uuid default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.rooms where id=p_room and host_id=auth.uid() and ended_at is null for update;
  if not found then raise exception 'host only'; end if;
  if p_remove is not null then
    delete from public.room_guests where id=p_remove and room_id=p_room;
    if not found then raise exception 'guest not found'; end if;
  end if;
  update public.rooms set allow_guests=p_allow where id=p_room;
end $$;
revoke all on function public.manage_guests(uuid,boolean,uuid) from public,anon;
grant execute on function public.manage_guests(uuid,boolean,uuid) to authenticated;

create or replace function public._room_full(p_room uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select (r.capacity is not null or r.allow_guests) and (select count(*) from public.room_members where room_id=r.id)
       + (select count(*) from public.room_guests where room_id=r.id) >= coalesce(r.capacity,20)
  from public.rooms r where r.id=p_room
$$;
revoke all on function public._room_full(uuid) from public,anon,authenticated;

create or replace function public._room_filled(p_room uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r public.rooms; m record;
begin
  select * into r from public.rooms where id=p_room;
  if r.id is null or r.confirmed_date is not null or r.capacity is null then return; end if;
  if (select count(*) from public.room_members where room_id=p_room and submitted_at is not null)
   + (select count(*) from public.room_guests where room_id=p_room and submitted_at is not null) <> r.capacity then return; end if;
  for m in select user_id from public.room_members where room_id=p_room loop
    perform public.notify(m.user_id,'all_submitted',p_room,null,jsonb_build_object('is_host',m.user_id=r.host_id));
  end loop;
end $$;
revoke all on function public._room_filled(uuid) from public,anon,authenticated;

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
    'member_count',cnt,'capacity',r.capacity,'range_start',r.range_start,'range_end',r.range_end,'playtime',r.playtime_min,
    'guest_open',r.allow_guests and r.confirmed_date is null and r.range_end>=public.kst_today() and not public._room_full(r.id),
    'guest_return',guests>0);
end $$;
grant execute on function public.invite_preview(text) to anon,authenticated;

-- 서버 전용. route.ts에서 기존 캘린더의 바쁜 시간을 빼고 익명화한 가능 시간만 전달한다.
create function public.guest_access(p_code text,p_action text,p_secret text,p_name text,p_slots jsonb)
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
      'range_start',r.range_start,'range_end',r.range_end,'playtime_min',r.playtime_min,'pref_start',r.pref_start,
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
revoke all on function public.guest_access(text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.guest_access(text,text,text,text,jsonb) to service_role;
