-- 나의 기록 1단계 (계획 문서 4장)
-- 예정·진행 중은 저장하지 않고 계산합니다. 끝난 회차만 record_plays에 한 줄로 남깁니다.
-- 원본 키: 개인 일정 'e:<series_id>:<회차 날짜>', 확정 모임 'm:<room_id>'
-- 모든 기록 표는 나만 봅니다(RLS).

-- ───────────────────────── 설정 ─────────────────────────
alter table public.user_settings
  add column if not exists records_enabled boolean not null default false,
  add column if not exists records_paused_at timestamptz,
  add column if not exists records_gaps jsonb not null default '[]'::jsonb, -- [{ "from": "2026-11-02", "to": "2026-12-16" }]
  add column if not exists records_synced_at timestamptz;

-- ───────────────────────── 반복 일정 묶음 ─────────────────────────
-- 반복 일정을 "이 날만/이후 전부"로 고쳐 새 일정이 생겨도 같은 묶음 id를 가짐
alter table public.events add column if not exists series_id uuid;
update public.events set series_id = id where series_id is null;

create or replace function public._event_series_default() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.series_id is null then new.series_id := new.id; end if;
  return new;
end $$;
drop trigger if exists events_series_default on public.events;
create trigger events_series_default before insert on public.events
  for each row execute function public._event_series_default();
revoke execute on function public._event_series_default() from anon, authenticated, public;

create index if not exists events_user_category_idx on public.events (user_id, category_id);

-- 확정 모임의 "내 카테고리" (set_meeting_category로만 바꿈)
alter table public.room_members add column if not exists category_id uuid references public.categories on delete set null;
create index if not exists room_members_category_id_idx on public.room_members (category_id);

-- ───────────────────────── 표 ─────────────────────────
create table if not exists public.record_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 10),
  icon text not null default 'flower',
  color text check (color in ('red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink')), -- null = 회색
  position int not null default 0,
  link_default boolean not null default false, -- 카테고리 없는 일정("기본")을 받음
  default_collect_from date,                   -- link_default일 때 수집 시작일 (null = 전부)
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
create unique index if not exists record_collections_default_idx on public.record_collections (user_id) where link_default;

create table if not exists public.record_collection_links (
  category_id uuid primary key references public.categories on delete cascade, -- 카테고리당 한 곳
  collection_id uuid not null references public.record_collections on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  collect_from date, -- null = 지난 일정 전부
  created_at timestamptz not null default now()
);
create index if not exists record_collection_links_collection_idx on public.record_collection_links (collection_id);
create index if not exists record_collection_links_user_idx on public.record_collection_links (user_id);

create table if not exists public.record_works (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  collection_id uuid not null references public.record_collections on delete restrict, -- 컬렉션 삭제 전 옮기기
  title text not null check (char_length(btrim(title)) between 1 and 60),
  title_norm text generated always as (lower(regexp_replace(title, '[[:space:][:punct:]]', '', 'g'))) stored,
  title_edited boolean not null default false,
  source_series uuid, -- 자동으로 만든 작품이면 그 일정 묶음
  source_room uuid,   -- 확정 모임으로 만든 작품이면 그 방
  dup_hint boolean not null default false,
  -- 2단계 칸 (표만 먼저)
  cover_path text,
  rating numeric(2,1) check (rating between 0.5 and 5 and rating * 2 = floor(rating * 2)),
  one_liner text check (char_length(one_liner) <= 60),
  review text check (char_length(review) <= 2000),
  spoiler_memo text check (char_length(spoiler_memo) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists record_works_user_collection_idx on public.record_works (user_id, collection_id);
create index if not exists record_works_collection_idx on public.record_works (collection_id);
create index if not exists record_works_user_title_idx on public.record_works (user_id, title_norm);
create index if not exists record_works_user_series_idx on public.record_works (user_id, source_series);
create index if not exists record_works_user_room_idx on public.record_works (user_id, source_room);

create table if not exists public.record_runs ( -- 2단계 화면
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.record_works on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 30),
  created_at timestamptz not null default now()
);
create index if not exists record_runs_work_idx on public.record_runs (work_id);
create index if not exists record_runs_user_idx on public.record_runs (user_id);

create table if not exists public.record_plays (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  work_id uuid not null references public.record_works on delete cascade,
  run_id uuid references public.record_runs on delete set null,
  source_type text not null check (source_type in ('event', 'meeting', 'manual', 'shared')),
  source_key text,
  source_event_id uuid references public.events on delete set null,
  source_room_id uuid references public.rooms on delete set null,
  src_category uuid, -- 수집할 때의 카테고리 (null = "기본"). "사라짐"을 연결된 범위 안에서만 판단하려고
  source_gone boolean not null default false,
  src_title text,
  date date,
  date_precision text not null default 'day' check (date_precision in ('day', 'month', 'year', 'unknown')),
  start_min int check (start_min between 0 and 1410),
  end_min int check (end_min > start_min and end_min <= 2880),
  time_edited boolean not null default false,
  status text not null default 'auto' check (status in ('auto', 'confirmed', 'not_played', 'excluded')),
  seq_override int,
  role text check (role in ('player', 'gm', 'sub_gm', 'watch', 'etc')),
  character text check (char_length(character) <= 30),
  memo text check (char_length(memo) <= 500),
  review text check (char_length(review) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((start_min is null) = (end_min is null)),
  check (date_precision = 'day' or start_min is null),
  check ((date is null) = (date_precision = 'unknown'))
);
create unique index if not exists record_plays_user_key_idx on public.record_plays (user_id, source_key) where source_key is not null;
create index if not exists record_plays_user_work_idx on public.record_plays (user_id, work_id);
create index if not exists record_plays_work_idx on public.record_plays (work_id);
create index if not exists record_plays_user_date_idx on public.record_plays (user_id, date desc);
create index if not exists record_plays_run_idx on public.record_plays (run_id);
create index if not exists record_plays_event_idx on public.record_plays (source_event_id);
create index if not exists record_plays_room_idx on public.record_plays (source_room_id);

-- 지운 작품의 원본 키: 다음 수집 때 다시 들어오지 않게
create table if not exists public.record_skips (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  source_key text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, source_key)
);

-- updated_at
create or replace function public._touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public._touch_updated_at() from anon, authenticated, public;
drop trigger if exists record_works_touch on public.record_works;
create trigger record_works_touch before update on public.record_works for each row execute function public._touch_updated_at();
drop trigger if exists record_plays_touch on public.record_plays;
create trigger record_plays_touch before update on public.record_plays for each row execute function public._touch_updated_at();

-- ───────────────────────── 보안 규칙 ─────────────────────────
alter table public.record_collections enable row level security;
alter table public.record_collection_links enable row level security;
alter table public.record_works enable row level security;
alter table public.record_runs enable row level security;
alter table public.record_plays enable row level security;
alter table public.record_skips enable row level security;

create policy "record_collections 내 것" on public.record_collections for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "record_collection_links 내 것" on public.record_collection_links for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.categories c where c.id = category_id and c.user_id = (select auth.uid()))
    and exists (select 1 from public.record_collections k where k.id = collection_id and k.user_id = (select auth.uid()))
  );

create policy "record_works 내 것" on public.record_works for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.record_collections k where k.id = collection_id and k.user_id = (select auth.uid()))
  );

create policy "record_runs 내 것" on public.record_runs for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.record_works w where w.id = work_id and w.user_id = (select auth.uid()))
  );

create policy "record_plays 내 것" on public.record_plays for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.record_works w where w.id = work_id and w.user_id = (select auth.uid()))
    and (run_id is null or exists (select 1 from public.record_runs r where r.id = run_id and r.user_id = (select auth.uid())))
  );

create policy "record_skips 내 것" on public.record_skips for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ───────────────────────── 수집 ─────────────────────────
-- 그 날짜 00:00(한국 시간)에서 m분 뒤
create or replace function public._kst_at(d date, m int) returns timestamptz
language sql immutable set search_path = public as $$
  select (d::timestamp + make_interval(mins => m)) at time zone 'Asia/Seoul'
$$;

-- 기록 꺼 둔 동안 건너뛴 날인지
create or replace function public._records_in_gap(p_gaps jsonb, d date) returns boolean
language sql immutable set search_path = public as $$
  select exists (
    select 1 from jsonb_array_elements(coalesce(p_gaps, '[]'::jsonb)) g
    where d between (g->>'from')::date and (g->>'to')::date
  )
$$;

-- 끝난 원본 회차 펼치기 (나만, security invoker)
-- p_cats: [{ "cat": 카테고리 id 또는 null, "def": "기본"이면 true, "coll": 컬렉션 id, "from": 수집 시작일 }]
-- 확정 모임은 내 room_members.category_id가 p_cats에 있을 때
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
         r.confirmed_start, r.confirmed_start + r.playtime_min
  from room_members rm
  join rooms r on r.id = rm.room_id
  join cats c on not c.def and c.cat = rm.category_id
  cross join gaps
  where rm.user_id = auth.uid()
    and r.confirmed_date is not null
    and r.confirmed_date >= coalesce(c.f, r.confirmed_date)
    and _kst_at(r.confirmed_date, r.confirmed_start + r.playtime_min) < now()
    and not _records_in_gap(gaps.g, r.confirmed_date)
$$;

-- 지금 연결 상태를 p_cats 모양으로
create or replace function public._records_links() returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object('cat', l.category_id, 'def', false, 'coll', l.collection_id, 'from', l.collect_from) as x
    from record_collection_links l where l.user_id = auth.uid()
    union all
    select jsonb_build_object('cat', null, 'def', true, 'coll', k.id, 'from', k.default_collect_from)
    from record_collections k where k.user_id = auth.uid() and k.link_default
  ) s
$$;

-- 회차에 사용자가 넣은 것이 있는지 (있으면 원본이 사라져도 지우지 않음)
create or replace function public._record_play_touched(p record_plays) returns boolean
language sql stable set search_path = public as $$
  select p.status <> 'auto' or p.time_edited or p.role is not null or p.character is not null
      or p.memo is not null or p.review is not null or p.seq_override is not null or p.run_id is not null
$$;

create or replace function public._record_work_touched(w record_works) returns boolean
language sql stable set search_path = public as $$
  select w.title_edited or w.rating is not null or w.one_liner is not null or w.review is not null
      or w.spoiler_memo is not null or w.cover_path is not null
$$;

/**
 * 수집: 연결된 카테고리의 끝난 일정·확정 모임을 회차로 넣고, 바뀐 것은 고치고, 사라진 것은 정리.
 * 기록 탭을 열 때, 켜기·연결을 바꾼 직후 부름. 1분 안에 다시 부르면 건너뜀(p_force로 무시)
 */
create or replace function public.records_sync(p_force boolean default false) returns json
language plpgsql security invoker set search_path = public as $$
declare
  me uuid := auth.uid();
  s user_settings;
  links jsonb;
  n_added int := 0;
  n_removed int := 0;
  n_gone int := 0;
  n_new_works int := 0;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select * into s from user_settings where user_id = me for update;
  if not coalesce(s.records_enabled, false) then
    return json_build_object('skipped', true, 'added', 0, 'removed', 0, 'gone', 0);
  end if;
  if not p_force and s.records_synced_at is not null and s.records_synced_at > now() - interval '1 minute' then
    return json_build_object('skipped', true, 'added', 0, 'removed', 0, 'gone', 0);
  end if;

  links := _records_links();
  drop table if exists _rec_src;
  -- 같은 날 "이 날만" 일정과 쪼갠 반복 일정이 겹치면 키가 두 번 나올 수 있어 하나만
  create temp table _rec_src on commit drop as
    select distinct on (x.source_key) x.* from _records_src(links) x order by x.source_key, x.start_min nulls last;
  create index on _rec_src (source_key);

  -- 1) 새 작품: 아직 작품이 없는 일정 묶음·모임 (제목 = 가장 최근 회차 제목 / 모임 게임 이름)
  with fresh as (
    select x.* from _rec_src x
    where not exists (select 1 from record_plays p where p.user_id = me and p.source_key = x.source_key)
      and not exists (select 1 from record_skips k where k.user_id = me and k.source_key = x.source_key)
  ),
  ins as (
    insert into record_works (user_id, collection_id, title, source_series, source_room)
    select me, f.collection_id, left(btrim(f.title), 60), f.series_id, f.room_id
    from (
      select distinct on (coalesce(fr.series_id, fr.room_id)) fr.*
      from fresh fr
      where (fr.kind = 'event' and not exists (select 1 from record_works w where w.user_id = me and w.source_series = fr.series_id))
         or (fr.kind = 'meeting' and not exists (select 1 from record_works w where w.user_id = me and w.source_room = fr.room_id))
      order by coalesce(fr.series_id, fr.room_id), fr.d desc
    ) f
    returning id
  )
  select count(*) into n_new_works from ins;

  -- 비슷한 작품 안내: 같은 컬렉션에 이름이 같거나 한쪽이 다른 쪽을 포함(길이 차 2자 이하)
  if n_new_works > 0 then
    update record_works w set dup_hint = true
    where w.user_id = me and not w.dup_hint and w.created_at = now()
      and exists (
        select 1 from record_works o
        where o.user_id = me and o.id <> w.id and o.collection_id = w.collection_id and o.created_at < now()
          and (o.title_norm = w.title_norm
               or ((strpos(o.title_norm, w.title_norm) > 0 or strpos(w.title_norm, o.title_norm) > 0)
                   and abs(char_length(o.title_norm) - char_length(w.title_norm)) <= 2
                   and least(char_length(o.title_norm), char_length(w.title_norm)) >= 2))
      );
  end if;

  -- 2) 새 회차
  with ins as (
    insert into record_plays (user_id, work_id, source_type, source_key, source_event_id, source_room_id, src_category,
                              src_title, date, date_precision, start_min, end_min)
    select me, w.id, x.kind, x.source_key, x.event_id, x.room_id, x.category_id,
           x.title, x.d, 'day', x.start_min, x.end_min
    from _rec_src x
    cross join lateral (
      select w.id from record_works w
      where w.user_id = me
        and ((x.kind = 'event' and w.source_series = x.series_id) or (x.kind = 'meeting' and w.source_room = x.room_id))
      order by w.created_at limit 1
    ) w
    where not exists (select 1 from record_plays p where p.user_id = me and p.source_key = x.source_key)
      and not exists (select 1 from record_skips k where k.user_id = me and k.source_key = x.source_key)
    on conflict do nothing
    returning id
  )
  select count(*) into n_added from ins;

  -- 3) 있는 회차의 자동값 고치기
  update record_plays p set
    src_title = x.title,
    src_category = x.category_id,
    source_event_id = coalesce(x.event_id, p.source_event_id),
    source_gone = false,
    date = case when p.time_edited then p.date else x.d end,
    start_min = case when p.time_edited then p.start_min else x.start_min end,
    end_min = case when p.time_edited then p.end_min else x.end_min end
  from _rec_src x
  where p.user_id = me and p.source_key = x.source_key
    and (p.src_title is distinct from x.title or p.src_category is distinct from x.category_id or p.source_gone
         or p.source_event_id is distinct from coalesce(x.event_id, p.source_event_id)
         or (not p.time_edited and (p.date is distinct from x.d or p.start_min is distinct from x.start_min or p.end_min is distinct from x.end_min)));

  -- 작품 제목: 고치지 않았고 그 묶음(또는 모임)의 회차만 있으면 원본 제목을 따라감
  update record_works w set title = left(btrim(t.title), 60)
  from (select distinct on (series_id) series_id, title from _rec_src where kind = 'event' order by series_id, d desc) t
  where w.user_id = me and w.source_series = t.series_id and not w.title_edited and w.title <> left(btrim(t.title), 60)
    and not exists (select 1 from record_plays p where p.work_id = w.id and (p.source_key is null or p.source_key not like 'e:' || t.series_id || ':%'));
  update record_works w set title = left(btrim(t.title), 60)
  from (select room_id, title from _rec_src where kind = 'meeting') t
  where w.user_id = me and w.source_room = t.room_id and not w.title_edited and w.title <> left(btrim(t.title), 60)
    and not exists (select 1 from record_plays p where p.work_id = w.id and p.source_key is distinct from 'm:' || t.room_id);

  -- 카테고리를 다른 연결 컬렉션으로 바꿨으면: 손대지 않은 자동 작품만 옮김
  update record_works w set collection_id = t.collection_id
  from (
    select distinct on (coalesce(series_id, room_id)) series_id, room_id, collection_id
    from _rec_src order by coalesce(series_id, room_id), d desc
  ) t
  where w.user_id = me and w.collection_id <> t.collection_id
    and ((t.series_id is not null and w.source_series = t.series_id) or (t.room_id is not null and w.source_room = t.room_id))
    and not _record_work_touched(w)
    and not exists (
      select 1 from record_plays p where p.work_id = w.id
        and (_record_play_touched(p) or p.source_key is null
             or (t.series_id is not null and p.source_key not like 'e:' || t.series_id || ':%')
             or (t.room_id is not null and p.source_key <> 'm:' || t.room_id))
    );

  -- 4) 사라진 회차: 아직 연결된 범위(그 카테고리가 연결돼 있고, 시작일 뒤, 건너뛴 기간 밖)에서만 판단
  drop table if exists _rec_gone;
  create temp table _rec_gone on commit drop as
  select p.* from record_plays p
  where p.user_id = me and p.source_type in ('event', 'meeting') and p.status in ('auto', 'confirmed')
    and p.date is not null
    and not exists (select 1 from _rec_src x where x.source_key = p.source_key)
    and not _records_in_gap(s.records_gaps, p.date)
    and exists (
      select 1 from jsonb_array_elements(links) l
      where ((p.src_category is null and p.source_type = 'event' and (l->>'def')::boolean)
             or (p.src_category is not null and (l->>'cat')::uuid = p.src_category))
        and p.date >= coalesce((l->>'from')::date, p.date)
    );

  with del as (
    delete from record_plays p using _rec_gone g
    where p.id = g.id and not _record_play_touched(p)
      and not _record_work_touched((select w from record_works w where w.id = p.work_id))
    returning p.id
  )
  select count(*) into n_removed from del;

  with up as (
    update record_plays p set source_gone = true
    from _rec_gone g where p.id = g.id and not p.source_gone
    returning p.id
  )
  select count(*) into n_gone from up;

  -- 회차가 하나도 안 남은 자동 작품(손대지 않은 것)은 지움
  delete from record_works w
  where w.user_id = me and (w.source_series is not null or w.source_room is not null)
    and not _record_work_touched(w)
    and not exists (select 1 from record_plays p where p.work_id = w.id);

  update user_settings set records_synced_at = now() where user_id = me;
  return json_build_object('skipped', false, 'added', n_added, 'removed', n_removed, 'gone', n_gone);
end $$;

-- 켜기·연결 전에 "지난 일정 N개가 들어가요" (카테고리별, 이미 있는 회차 빼고)
-- p_category_ids: 고른 카테고리, p_link_default: "기본" 포함, p_from: 수집 시작일(null = 전부)
create or replace function public.records_preview(p_category_ids uuid[], p_link_default boolean, p_from date)
returns json
language sql stable security invoker set search_path = public as $$
  with cats as (
    select coalesce(jsonb_agg(jsonb_build_object('cat', c, 'def', false, 'coll', null, 'from', p_from)), '[]'::jsonb)
      || case when p_link_default then jsonb_build_array(jsonb_build_object('cat', null, 'def', true, 'coll', null, 'from', p_from)) else '[]'::jsonb end as j
    from unnest(coalesce(p_category_ids, '{}')) c
  ),
  src as (
    select x.* from cats, _records_src(cats.j) x
    where not exists (select 1 from record_plays p where p.user_id = auth.uid() and p.source_key = x.source_key)
      and not exists (select 1 from record_skips k where k.user_id = auth.uid() and k.source_key = x.source_key)
  )
  select json_build_object(
    'total', (select count(*) from src),
    'by_category', (select coalesce(json_agg(json_build_object('category_id', category_id, 'kind', kind, 'count', n)), '[]'::json)
                    from (select category_id, kind, count(*) n from src group by category_id, kind) g)
  )
$$;

/**
 * 기록 켜기 (L-00): 카테고리마다 같은 이름의 컬렉션을 만들거나 찾아서 연결하고 수집까지 한 번에.
 * p_links: [{ "category_id": uuid 또는 null("기본"), "name": 컬렉션 이름 }]
 */
create or replace function public.records_enable(p_links jsonb, p_from date) returns json
language plpgsql security invoker set search_path = public as $$
declare
  me uuid := auth.uid();
  x jsonb;
  cat uuid;
  cname text;
  ccolor text;
  coll uuid;
  pos int;
begin
  if me is null then raise exception 'not authenticated'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_links, '[]'::jsonb)) loop
    cat := nullif(x->>'category_id', '')::uuid;
    cname := left(btrim(coalesce(x->>'name', '')), 10);
    ccolor := null;
    if cat is not null then
      select c.color, coalesce(nullif(cname, ''), c.name) into ccolor, cname from categories c where c.id = cat and c.user_id = me;
      if not found then raise exception '카테고리를 찾지 못했어요'; end if;
    end if;
    if coalesce(cname, '') = '' then cname := '기본'; end if;
    select id into coll from record_collections where user_id = me and name = cname;
    if coll is null then
      select coalesce(max(position) + 1, 0) into pos from record_collections where user_id = me;
      insert into record_collections (user_id, name, color, position) values (me, cname, ccolor, pos) returning id into coll;
    end if;
    if cat is null then
      update record_collections set link_default = false where user_id = me and link_default and id <> coll;
      update record_collections set link_default = true, default_collect_from = p_from where id = coll;
    else
      insert into record_collection_links (category_id, collection_id, user_id, collect_from)
      values (cat, coll, me, p_from)
      on conflict (category_id) do update set collection_id = excluded.collection_id, collect_from = excluded.collect_from;
    end if;
  end loop;
  update user_settings set records_enabled = true, records_paused_at = null where user_id = me;
  return records_sync(true);
end $$;

-- 기록 메뉴 숨기기 (모은 기록은 그대로)
create or replace function public.records_disable() returns void
language plpgsql security invoker set search_path = public as $$
begin
  update user_settings set records_enabled = false, records_paused_at = now() where user_id = auth.uid();
end $$;

-- 다시 켜기. p_fill_gap = 쉬는 동안의 일정도 가져올지
create or replace function public.records_resume(p_fill_gap boolean) returns json
language plpgsql security invoker set search_path = public as $$
declare
  s user_settings;
  f date;
  t date := kst_today() - 1;
begin
  select * into s from user_settings where user_id = auth.uid() for update;
  if s.records_paused_at is not null and not p_fill_gap then
    f := (s.records_paused_at at time zone 'Asia/Seoul')::date;
    if f <= t then
      update user_settings
      set records_gaps = coalesce(records_gaps, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('from', f, 'to', t))
      where user_id = auth.uid();
    end if;
  end if;
  update user_settings set records_enabled = true, records_paused_at = null where user_id = auth.uid();
  return records_sync(true);
end $$;

-- 기록 전체 삭제: 기록·컬렉션·연결을 모두 지우고 메뉴를 숨김 (원본 일정은 그대로)
create or replace function public.records_delete_all() returns void
language plpgsql security invoker set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  delete from record_plays where user_id = me;
  delete from record_runs where user_id = me;
  delete from record_works where user_id = me;
  delete from record_collection_links where user_id = me;
  delete from record_collections where user_id = me;
  delete from record_skips where user_id = me;
  update user_settings
  set records_enabled = false, records_paused_at = null, records_gaps = '[]'::jsonb, records_synced_at = null
  where user_id = me;
end $$;

-- 작품 삭제: 자동으로 들어온 원본 키는 남겨 다시 수집되지 않게
create or replace function public.records_delete_work(p_work uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  insert into record_skips (user_id, source_key)
  select me, p.source_key from record_plays p where p.work_id = p_work and p.user_id = me and p.source_key is not null
  on conflict do nothing;
  delete from record_works where id = p_work and user_id = me;
end $$;

-- 컬렉션 삭제: 기록이 있으면 p_move_to로 옮기거나(p_move_to null이면) 같이 지움
create or replace function public.records_delete_collection(p_collection uuid, p_move_to uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare
  me uuid := auth.uid();
  w record;
begin
  if not exists (select 1 from record_collections where id = p_collection and user_id = me) then
    raise exception '컬렉션을 찾지 못했어요';
  end if;
  if p_move_to is not null then
    if p_move_to = p_collection or not exists (select 1 from record_collections where id = p_move_to and user_id = me) then
      raise exception '옮길 컬렉션을 찾지 못했어요';
    end if;
    update record_works set collection_id = p_move_to where collection_id = p_collection and user_id = me;
  else
    for w in select id from record_works where collection_id = p_collection and user_id = me loop
      perform records_delete_work(w.id);
    end loop;
  end if;
  delete from record_collections where id = p_collection and user_id = me;
end $$;

-- 확정 모임의 내 카테고리 (나만 씀)
create or replace function public.set_meeting_category(p_room uuid, p_category uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if p_category is not null and not exists (select 1 from categories where id = p_category and user_id = auth.uid()) then
    raise exception '카테고리를 찾지 못했어요';
  end if;
  update room_members set category_id = p_category where room_id = p_room and user_id = auth.uid();
  if not found then raise exception '모임방 멤버가 아니에요'; end if;
end $$;

revoke execute on function public._kst_at(date, int) from anon, public;
revoke execute on function public._records_in_gap(jsonb, date) from anon, public;
revoke execute on function public._records_src(jsonb) from anon, public;
revoke execute on function public._records_links() from anon, public;
revoke execute on function public._record_play_touched(record_plays) from anon, public;
revoke execute on function public._record_work_touched(record_works) from anon, public;
revoke execute on function public.records_sync(boolean) from anon, public;
revoke execute on function public.records_preview(uuid[], boolean, date) from anon, public;
revoke execute on function public.records_enable(jsonb, date) from anon, public;
revoke execute on function public.records_disable() from anon, public;
revoke execute on function public.records_resume(boolean) from anon, public;
revoke execute on function public.records_delete_all() from anon, public;
revoke execute on function public.records_delete_work(uuid) from anon, public;
revoke execute on function public.records_delete_collection(uuid, uuid) from anon, public;
revoke execute on function public.set_meeting_category(uuid, uuid) from anon, public;
grant execute on function public._kst_at(date, int) to authenticated;
grant execute on function public._records_in_gap(jsonb, date) to authenticated;
grant execute on function public._records_src(jsonb) to authenticated;
grant execute on function public._records_links() to authenticated;
grant execute on function public._record_play_touched(record_plays) to authenticated;
grant execute on function public._record_work_touched(record_works) to authenticated;
grant execute on function public.records_sync(boolean) to authenticated;
grant execute on function public.records_preview(uuid[], boolean, date) to authenticated;
grant execute on function public.records_enable(jsonb, date) to authenticated;
grant execute on function public.records_disable() to authenticated;
grant execute on function public.records_resume(boolean) to authenticated;
grant execute on function public.records_delete_all() to authenticated;
grant execute on function public.records_delete_work(uuid) to authenticated;
grant execute on function public.records_delete_collection(uuid, uuid) to authenticated;
grant execute on function public.set_meeting_category(uuid, uuid) to authenticated;

-- ───────────────────────── 표 권한 ─────────────────────────
-- 새 Supabase 프로젝트는 anon에 표 권한을 다 열어 두므로 좁힘 (0023과 같은 방식)
revoke all on public.record_collections from anon;
revoke all on public.record_collection_links from anon;
revoke all on public.record_works from anon;
revoke all on public.record_runs from anon;
revoke all on public.record_plays from anon;
revoke all on public.record_skips from anon;
grant select, insert, update, delete on public.record_collections to authenticated;
grant select, insert, update, delete on public.record_collection_links to authenticated;
grant select, insert, update, delete on public.record_works to authenticated;
grant select, insert, update, delete on public.record_runs to authenticated;
grant select, insert, update, delete on public.record_plays to authenticated;
grant select, insert, update, delete on public.record_skips to authenticated;
