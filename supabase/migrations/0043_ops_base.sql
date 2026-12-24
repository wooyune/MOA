-- 0043: 서비스 운영자 권한 · 기능 공개 설정 · 운영자 작업 기록 (Moa 2.0 2차)
-- 운영자는 모임방의 방장(rooms.host_id)과 상관없는 별도 권한. 기존 표와 함수는 바꾸지 않음. 되돌리기는 supabase/rollback/0043.sql
--
-- 운영자 넣기·빼기는 여기(DB)에서만 함. 화면·API·함수는 일부러 만들지 않음 (docs/moa-2.0/phase-2/ops.md)
--   insert into public.app_admins(user_id, role) select id, 'owner' from public.profiles where lower(nickname) = lower('닉네임');
--   delete from public.app_admins where user_id = (select id from public.profiles where lower(nickname) = lower('닉네임'));

-- ── 표: 아무에게도 권한을 주지 않음. 아래 함수로만 읽고 씀 ──
create table public.app_admins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'viewer')), -- owner 전체, viewer 통계만
  created_at timestamptz not null default now()
);
create table public.admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  admin uuid references public.profiles(id) on delete set null,
  action text not null,
  target text -- 기능 이름이나 글 번호만. 닉네임·본문은 넣지 않음
);
create index admin_log_at on public.admin_log (at);
create index admin_log_admin on public.admin_log (admin);
create table public.feature_flags (
  key text primary key,
  level smallint not null default 0 check (level between 0 and 2), -- 0 비활성, 1 테스트 사용자만, 2 전체
  first_on_at timestamptz, -- 처음으로 전체에 공개한 때. 껐다 켜도 그대로
  changed_at timestamptz not null default now()
);
create table public.feature_testers (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
alter table public.admin_log enable row level security;
alter table public.feature_flags enable row level security;
alter table public.feature_testers enable row level security;
revoke all on public.app_admins, public.admin_log, public.feature_flags, public.feature_testers from public, anon, authenticated, service_role;
insert into public.feature_flags(key) values ('feedback'), ('news'), ('stats');

-- ── 안에서만 쓰는 함수 ──
/* 부른 사람의 운영자 상태. mfa = 명단에는 있지만 이번 로그인에서 2단계 인증을 하지 않음 */
create function public._ops_role() returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select case when auth.jwt()->>'aal' = 'aal2' then a.role else 'mfa' end
    from public.app_admins a where a.user_id = auth.uid()), 'none')
$$;

/* 모든 admin_ 함수의 첫 줄. p_owner면 owner만, 아니면 viewer도 */
create function public._admin(p_owner boolean) returns void language plpgsql stable security definer set search_path = '' as $$
declare r text := public._ops_role();
begin
  if r = 'owner' or (r = 'viewer' and p_owner is false) then return; end if;
  raise exception 'not found' using errcode = '42501';
end $$;

create function public._log(p_action text, p_target text) returns void language sql security definer set search_path = '' as $$
  insert into public.admin_log(admin, action, target) values (auth.uid(), p_action, p_target)
$$;

create function public._feature(p_key text, p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select f.level = 2 or (f.level = 1 and exists (select 1 from public.feature_testers t where t.user_id = p_user))
    from public.feature_flags f where f.key = p_key), false)
$$;

/* 통계에 넣을 사람인지 (운영자·테스트 사용자가 아님) */
create function public._outsider(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.app_admins where user_id = p_user)
    and not exists (select 1 from public.feature_testers where user_id = p_user)
$$;

/* 매일 00:20(한국). 뒤 마이그레이션이 이어서 바꿈 */
create function public.ops_nightly() returns void language sql security definer set search_path = '' as $$
  delete from public.admin_log where at < now() - interval '1 year'
$$;

-- ── 로그인한 사람: 자기 것만 ──
create function public.admin_state() returns text language sql stable security definer set search_path = '' as $$
  select public._ops_role()
$$;

create function public.my_features() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('keys', coalesce((select jsonb_agg(f.key order by f.key) from public.feature_flags f
    where auth.uid() is not null and public._feature(f.key, auth.uid())), '[]'::jsonb))
$$;

-- ── 운영자(owner) ──
create function public.admin_flags() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._admin(true);
  return jsonb_build_object(
    'flags', (select coalesce(jsonb_agg(jsonb_build_object('key', f.key, 'level', f.level, 'changed_at', f.changed_at) order by f.key), '[]'::jsonb) from public.feature_flags f),
    'testers', (select coalesce(jsonb_agg(p.nickname order by p.nickname), '[]'::jsonb) from public.feature_testers t join public.profiles p on p.id = t.user_id));
end $$;

create function public.admin_set_flag(p_key text, p_level int) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin(true);
  if p_level is null or p_level not between 0 and 2 or not exists (select 1 from public.feature_flags where key = p_key) then
    raise exception 'invalid flag' using errcode = '22023';
  end if;
  update public.feature_flags set level = p_level, changed_at = now(),
      first_on_at = case when p_level = 2 then coalesce(first_on_at, now()) else first_on_at end
    where key = p_key and level <> p_level;
  if found then perform public._log('flag', p_key || ':' || p_level); end if;
end $$;

create function public.admin_tester(p_nick text, p_on boolean) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  perform public._admin(true);
  select id into u from public.profiles where lower(nickname) = lower(btrim(p_nick));
  if u is null or p_on is null then return 'not_found'; end if;
  if p_on then insert into public.feature_testers(user_id) values (u) on conflict do nothing;
  else delete from public.feature_testers where user_id = u; end if;
  if found then perform public._log(case when p_on then 'tester_on' else 'tester_off' end, null); end if;
  return 'ok';
end $$;

/* 최근 것부터 50개. 다음 쪽은 마지막 id를 넣음 */
create function public.admin_logs(p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._admin(true);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'admin', p.nickname, 'action', l.action, 'target', l.target) order by l.id desc), '[]'::jsonb)
    from (select * from public.admin_log where p_before is null or id < p_before order by id desc limit 50) l
    left join public.profiles p on p.id = l.admin);
end $$;

revoke all on function public._ops_role(), public._admin(boolean), public._log(text, text), public._feature(text, uuid), public._outsider(uuid), public.ops_nightly(),
  public.admin_state(), public.my_features(), public.admin_flags(), public.admin_set_flag(text, int), public.admin_tester(text, boolean), public.admin_logs(bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_state(), public.my_features(), public.admin_flags(), public.admin_set_flag(text, int), public.admin_tester(text, boolean), public.admin_logs(bigint)
  to authenticated;

select cron.schedule('moa-ops-nightly', '20 15 * * *', 'select public.ops_nightly()');
