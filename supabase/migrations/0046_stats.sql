-- 0046: 이용 통계 수집 (Moa 2.0 2차). 꺼진 채로 적용. 0045 다음에 적용. 되돌리기는 supabase/rollback/0046.sql
-- 기존 표의 줄과 칸은 바꾸지 않음. rooms·room_members·room_guests에 적기용 트리거만 붙이고, 적다가 난 오류는 삼켜서 서비스를 막지 않음
-- 새 처리방침(약관 버전 3)에 동의한 회원과 그 회원이 만든 방만 적음. 제목·이름·메모·작품·초대 코드·주소는 칸 자체가 없음

create table public.stat_days ( -- 회원이 앱을 연 날(한국 날짜). 90일 보관
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  mobile boolean not null,
  pc boolean not null, -- 768px 이상 배치(태블릿 포함)
  primary key (user_id, day)
);
create index stat_days_day on public.stat_days (day);
create table public.stat_rooms ( -- 방. 만든 사람은 적지 않음. 방이 지워져도 남도록 연결 키 없음. 13개월 보관
  room_id uuid primary key,
  created_at timestamptz not null,
  mode text,
  first_confirmed_at timestamptz,
  deleted_at timestamptz,
  test boolean not null
);
create index stat_rooms_created on public.stat_rooms (created_at);
create table public.stat_members ( -- 회원이 처음 한 때. 탈퇴할 때까지
  user_id uuid primary key references public.profiles(id) on delete cascade,
  first_room_at timestamptz,
  second_room_at timestamptz,
  first_join_at timestamptz,
  by_link boolean,
  old_room boolean not null default false, -- 적기 전에 이미 방을 만든 적 있음: "첫 방"으로 세지 않음
  old_join boolean not null default false
);
create table public.stat_guests ( -- 게스트 참여. 이름 없음. 13개월 보관
  guest_id uuid primary key,
  joined_at timestamptz not null,
  submitted_at timestamptz,
  converted boolean not null default false, -- 30일 안에 같은 브라우저에서 가입함. 누구인지는 적지 않음
  test boolean not null
);
create index stat_guests_joined on public.stat_guests (joined_at);
create table public.stat_daily ( -- id 없는 합계. 계속 보관. 줄이 없으면 "자료 없음"
  day date not null,
  metric text not null,
  num int not null,
  den int,
  primary key (day, metric)
);
alter table public.stat_days enable row level security;
alter table public.stat_rooms enable row level security;
alter table public.stat_members enable row level security;
alter table public.stat_guests enable row level security;
alter table public.stat_daily enable row level security;
revoke all on public.stat_days, public.stat_rooms, public.stat_members, public.stat_guests, public.stat_daily from public, anon, authenticated, service_role;

insert into public.feature_flags(key) values ('stats');

-- ── 적기 ──
create function public._stats_on(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public._feature('stats', p_user) and exists (select 1 from public.user_settings where user_id = p_user and terms_version >= 3)
$$;

/* 적기 전에(또는 꺼 둔 사이에) 이미 한 적이 있는지 남김. 이미 적은 처음 값이 있으면 그대로.
   만든 사람 = 방과 같은 때에 들어간 사람(create_room). 만든 사람이 나간 옛 방은 알 수 없음 */
create function public._stats_seen(p_user uuid) returns void language sql security definer set search_path = '' as $$
  insert into public.stat_members as s (user_id, old_room, old_join)
    select p_user, bool_or(m.joined_at = r.created_at), bool_or(m.joined_at <> r.created_at)
      from public.room_members m join public.rooms r on r.id = m.room_id where m.user_id = p_user having count(*) > 0
  on conflict (user_id) do update set old_room = s.old_room or (s.first_room_at is null and excluded.old_room),
    old_join = s.old_join or (s.first_join_at is null and excluded.old_join)
    where (s.first_room_at is null and excluded.old_room and not s.old_room) or (s.first_join_at is null and excluded.old_join and not s.old_join)
$$;

create function public._stats_rooms() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.stat_rooms set deleted_at = now() where room_id = old.id;
  elsif tg_op = 'UPDATE' then
    update public.stat_rooms set mode = new.meet_mode, first_confirmed_at = coalesce(first_confirmed_at, new.confirmed_at) where room_id = new.id;
  elsif public._stats_on(new.host_id) then
    insert into public.stat_rooms(room_id, created_at, mode, test) values (new.id, new.created_at, new.meet_mode, not public._outsider(new.host_id));
    perform public._stats_seen(new.host_id); -- 이 방에는 아직 아무도 없으니 옛 방만 봄
    insert into public.stat_members as s (user_id, first_room_at) values (new.host_id, new.created_at)
    on conflict (user_id) do update set second_room_at = case when s.first_room_at is not null then coalesce(s.second_room_at, excluded.first_room_at) end,
      first_room_at = coalesce(s.first_room_at, excluded.first_room_at);
  end if;
  return null;
exception when others then
  raise warning 'stats: %', sqlstate; -- 값은 남기지 않음
  return null;
end $$;

/* 들어온 뒤에 나갔다 다시 들어와도 처음 값 */
create function public._stats_members() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public._stats_on(new.user_id) and not exists (select 1 from public.rooms where id = new.room_id and host_id = new.user_id and created_at = new.joined_at) then
    insert into public.stat_members as s (user_id, first_join_at, by_link, old_join) values (new.user_id, new.joined_at, new.via_link,
      exists (select 1 from public.room_members m join public.rooms r on r.id = m.room_id where m.user_id = new.user_id and m.room_id <> new.room_id and m.joined_at <> r.created_at))
    on conflict (user_id) do update set first_join_at = excluded.first_join_at, by_link = excluded.by_link, old_join = s.old_join or excluded.old_join
      where s.first_join_at is null;
  end if;
  return null;
exception when others then
  raise warning 'stats: %', sqlstate;
  return null;
end $$;

create function public._stats_guests() returns trigger language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  if tg_op = 'UPDATE' then
    update public.stat_guests set submitted_at = new.submitted_at where guest_id = new.id and submitted_at is null;
  else
    select host_id into h from public.rooms where id = new.room_id;
    if public._stats_on(h) then
      insert into public.stat_guests(guest_id, joined_at, submitted_at, test) values (new.id, new.joined_at, new.submitted_at, not public._outsider(h));
    end if;
  end if;
  return null;
exception when others then
  raise warning 'stats: %', sqlstate;
  return null;
end $$;

create trigger stats_rooms after insert or delete or update of confirmed_at, meet_mode on public.rooms for each row execute function public._stats_rooms();
create trigger stats_members after insert on public.room_members for each row execute function public._stats_members();
create trigger stats_guests after insert or update of submitted_at on public.room_guests for each row execute function public._stats_guests();

/* 앱을 연 날. 회원이 하루에 한 번(기기 구분마다) 부름 */
create function public.track_day(p_wide boolean) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null or p_wide is null or not public._stats_on(u) then return; end if;
  insert into public.stat_days as s (user_id, day, mobile, pc) values (u, public.kst_today(), not p_wide, p_wide)
  on conflict (user_id, day) do update set mobile = s.mobile or excluded.mobile, pc = s.pc or excluded.pc
    where (excluded.mobile and not s.mobile) or (excluded.pc and not s.pc);
  perform public._stats_seen(u);
end $$;

/* 방금 가입한 회원의 브라우저에 있던 게스트 열쇠로, 그 참여가 가입으로 이어졌다고만 표시. 서버(/api/guest/signup)만 부름 */
create function public.stats_guest_signup(p_user uuid, p_secrets text[]) returns void language sql security definer set search_path = '' as $$
  update public.stat_guests g set converted = true
    from guest_private.sessions s
    where s.guest = g.guest_id and not g.converted and g.joined_at > now() - interval '30 days'
      and s.browser_hash in (select sha256(convert_to(x, 'UTF8')) from unnest(p_secrets[1:50]) x where x is not null)
      and public._stats_on(p_user) and exists (select 1 from public.profiles where id = p_user and created_at > now() - interval '1 day')
$$;

-- ── 밤마다 합계 ──
/* 그 사이 모든 날의 하루치가 있는지. 수집을 껐던 날이 끼면 거짓 */
create function public._stats_covered(p_from date, p_to date) returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) = p_to - p_from + 1 from public.stat_daily where metric = 'dau' and day between p_from and p_to
$$;

/* 하루치(끝난 날만). 이미 적은 값은 바꾸지 않아서, 다시 돌리거나 회원이 탈퇴해도 그대로.
   비율은 관찰 기간이 끝난 날의 줄에 적음 (docs/moa-2.0/phase-2/implementation.md 작업 12) */
create function public._stats_roll(p_day date) returns void language plpgsql security definer set search_path = '' as $$
declare d0 timestamptz := p_day::timestamp at time zone 'Asia/Seoul';
begin
  if p_day >= public.kst_today() then return; end if;
  -- 하루 종일 켜져 있었고, 그 전에 새 처리방침에 동의한 회원이 있던 날만
  insert into public.stat_daily(day, metric, num)
    select p_day, 'dau', (select count(*) from public.stat_days where day = p_day and public._outsider(user_id))
    where exists (select 1 from public.feature_flags where key = 'stats' and level = 2 and changed_at < d0)
      and exists (select 1 from public.user_settings where terms_version >= 3 and terms_agreed_at < d0)
  on conflict do nothing;

  if public._stats_covered(p_day - 6, p_day) then
    insert into public.stat_daily(day, metric, num, den)
      select p_day, 'wau', count(distinct user_id), null from public.stat_days where day between p_day - 6 and p_day and public._outsider(user_id)
      union all
      select p_day, 'd' || k, count(*) filter (where exists (select 1 from public.stat_days s where s.user_id = p.id and s.day between p_day - 6 and p_day)), count(p.id)
        from unnest(array[7, 30]) k left join public.profiles p
          on (p.created_at at time zone 'Asia/Seoul')::date = p_day - k and p.nickname is not null and public._outsider(p.id)
        group by k
    on conflict do nothing;
  end if;

  if public._stats_covered(p_day - 14, p_day) then
    insert into public.stat_daily(day, metric, num, den)
      select p_day, 'confirm14', count(*) filter (where first_confirmed_at <= created_at + interval '14 days'), count(*)
        from public.stat_rooms where (created_at at time zone 'Asia/Seoul')::date = p_day - 14 and not test
    on conflict do nothing;
  end if;

  if public._stats_covered(p_day - 29, p_day) then
    insert into public.stat_daily(day, metric, num, den)
      with u as (select bool_or(mobile) m, bool_or(pc) c from public.stat_days where day between p_day - 29 and p_day and public._outsider(user_id) group by user_id)
      select p_day, 'mau', count(*), null from u
      union all select p_day, 'dev_mobile', count(*) filter (where m and not c), count(*) from u
      union all select p_day, 'dev_pc', count(*) filter (where c and not m), count(*) from u
      union all select p_day, 'dev_both', count(*) filter (where m and c), count(*) from u
    on conflict do nothing;
  end if;

  if public._stats_covered(p_day - 30, p_day) then
    insert into public.stat_daily(day, metric, num, den)
      select p_day, 'second30', count(*) filter (where second_room_at <= first_room_at + interval '30 days'), count(*)
        from public.stat_members where (first_room_at at time zone 'Asia/Seoul')::date = p_day - 30 and not old_room and public._outsider(user_id)
      union all
      select p_day, 'invite_host30', count(*) filter (where first_room_at <= first_join_at + interval '30 days'), count(*)
        from public.stat_members where (first_join_at at time zone 'Asia/Seoul')::date = p_day - 30 and not old_join and not old_room
          and (first_room_at is null or first_room_at >= first_join_at) and public._outsider(user_id)
      union all
      select p_day, 'guest_signup30', count(*) filter (where converted), count(*)
        from public.stat_guests where (joined_at at time zone 'Asia/Seoul')::date = p_day - 30 and not test
    on conflict do nothing;
  end if;
end $$;

/* 0044에 통계를 더함. 부분마다 따로라 하나가 실패해도 나머지는 함. 빠진 밤은 30일 전까지 다시 채움 */
create or replace function public.ops_nightly() returns void language plpgsql security definer set search_path = '' as $$
declare today date := public.kst_today();
begin
  begin delete from public.admin_log where at < now() - interval '1 year'; exception when others then raise warning 'ops log: %', sqlstate; end;
  begin delete from public.feedback where status = 'done' and done_at < now() - interval '1 year'; exception when others then raise warning 'ops feedback: %', sqlstate; end;
  begin
    for i in reverse 30..1 loop perform public._stats_roll(today - i); end loop;
  exception when others then raise warning 'ops stats: %', sqlstate; end;
  begin delete from public.stat_days where day < today - 90; exception when others then raise warning 'ops days: %', sqlstate; end;
  begin
    delete from public.stat_rooms where created_at < now() - interval '13 months';
    delete from public.stat_guests where joined_at < now() - interval '13 months';
  exception when others then raise warning 'ops rooms: %', sqlstate; end;
end $$;

revoke all on function public._stats_on(uuid), public._stats_seen(uuid), public._stats_rooms(), public._stats_members(), public._stats_guests(),
  public._stats_covered(date, date), public._stats_roll(date), public.track_day(boolean), public.stats_guest_signup(uuid, text[])
  from public, anon, authenticated, service_role;
grant execute on function public.track_day(boolean) to authenticated;
grant execute on function public.stats_guest_signup(uuid, text[]) to service_role;
