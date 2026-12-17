-- 비공개 회차에만 참여자를 기록한다. 계정이나 친구 관계를 수정하지 않는다.
begin;
alter table public.record_plays add column people jsonb not null default '[]'::jsonb
  check (jsonb_typeof(people)='array' and jsonb_array_length(people)<=100),
  add column campaign text check (char_length(campaign) between 1 and 30);
-- 표지: 비공개 버킷 covers의 내 폴더 파일 경로만 ({user_id}/{work_id}-{시각}.jpg). 파일은 lib/records/cover.ts가 600×800 JPEG(300KB 아래)로 줄여 올림
alter table public.record_works add constraint record_cover_path
  check (cover_path is null or cover_path ~ ('^' || user_id::text || '/[0-9a-f-]{36}-[0-9]{10,16}\.jpg$'));
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers', 'covers', false, 307200, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy "covers 내 폴더 올리기" on storage.objects for insert to authenticated
  with check (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "covers 내 폴더 읽기" on storage.objects for select to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "covers 내 폴더 지우기" on storage.objects for delete to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);

create function public.validate_play_people() returns trigger
language plpgsql security invoker set search_path = public, pg_temp as $$
declare p jsonb; seen text[] := '{}'; who uuid;
begin
  for p in select value from jsonb_array_elements(new.people) loop
    if jsonb_typeof(p) is distinct from 'object'
      or jsonb_typeof(p->'name') is distinct from 'string'
      or char_length(trim(p->>'name')) not between 1 and 40
      or coalesce(p->>'role','') not in ('','player','gm','sub_gm','watch','etc')
      or p->>'id' is null or p->>'id'=any(seen)
    then raise exception 'invalid participant'; end if;
    seen:=array_append(seen,p->>'id');
    who:=replace(p->>'id','local:','')::uuid;
    if p->>'id' = 'local:'||who::text then continue; end if;
    if p->>'id' <> who::text or who=new.user_id or not (
      exists (select from friendships where status='accepted' and
        ((requester=new.user_id and addressee=who) or (addressee=new.user_id and requester=who)))
      or (tg_op='UPDATE' and old.people @> jsonb_build_array(jsonb_build_object('id',who)))
    ) then raise exception 'invalid friend'; end if;
  end loop;
  return new;
end $$;
revoke execute on function public.validate_play_people() from public,anon,authenticated;
create trigger validate_play_people before insert or update of people on public.record_plays
for each row execute function public.validate_play_people();

create or replace function public._record_play_touched(p record_plays) returns boolean
language sql stable set search_path = public as $$
  select p.status <> 'auto' or p.time_edited or p.role is not null or p.character is not null
      or p.memo is not null or p.review is not null or p.seq_override is not null or p.run_id is not null
      or p.people <> '[]'::jsonb or p.campaign is not null
$$;

-- 합친 작품이 반복 일정의 다음 회차도 받게: 묶음 → 작품 (작품을 합칠 때 records_regroup이 넣음)
create table public.record_work_series (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  series_id uuid not null,
  work_id uuid not null references public.record_works on delete cascade,
  primary key (user_id, series_id)
);
create index record_work_series_work_idx on public.record_work_series (work_id);
alter table public.record_work_series enable row level security;
create policy "record_work_series 내 것" on public.record_work_series for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.record_work_series from anon;
grant select, insert, update, delete on public.record_work_series to authenticated;

-- 수집: 0024b와 같고, 새 작품·새 회차를 찾을 때 record_work_series를 먼저 봄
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
      where (fr.kind = 'event' and not exists (select 1 from record_works w where w.user_id = me and w.source_series = fr.series_id)
                               and not exists (select 1 from record_work_series a where a.user_id = me and a.series_id = fr.series_id))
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
      -- 합친 작품(record_work_series)이 먼저, 없으면 그 묶음·모임으로 만든 작품
      select id from (
        select a.work_id as id, 0 as pri, null::timestamptz as at from record_work_series a
        where x.kind = 'event' and a.user_id = me and a.series_id = x.series_id
        union all
        select w.id, 1, w.created_at from record_works w
        where w.user_id = me
          and ((x.kind = 'event' and w.source_series = x.series_id) or (x.kind = 'meeting' and w.source_room = x.room_id))
      ) c order by pri, at limit 1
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
  where w.user_id = me and w.collection_id <> t.collection_id and not w.collection_edited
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

-- 회차와 원본 키를 그대로 이동. 양쪽에 작품별 입력이 있으면 조용히 덮어쓰지 않는다.
create function public.records_regroup(p_from uuid, p_to uuid, p_split uuid default null, p_title text default null)
returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare src record_works; dst record_works; me uuid := auth.uid();
begin
  perform 1 from user_settings where user_id=me for update;
  select * into strict src from record_works where user_id=me and id=p_from for update;
  if p_split is not null then
    if not exists(select from record_plays where work_id=src.id and id<>p_split and status in ('auto','confirmed'))
      then raise exception 'cannot split last play'; end if;
    insert into record_works(collection_id,title,title_edited,collection_edited)
      values(src.collection_id,btrim(p_title),true,true) returning * into dst;
    update record_plays set work_id=dst.id,run_id=null where user_id=me and work_id=src.id and id=p_split;
    if not found then raise exception 'missing play'; end if;
  else
    select * into strict dst from record_works where user_id=me and id=p_to and id<>src.id for update;
    if (src.rating is not null and dst.rating is not null and src.rating<>dst.rating)
       or (src.cover_path is not null and dst.cover_path is not null and src.cover_path<>dst.cover_path)
       or (src.review is not null and dst.review is not null and src.review<>dst.review)
       or (src.one_liner is not null and dst.one_liner is not null and src.one_liner<>dst.one_liner)
       or (src.spoiler_memo is not null and dst.spoiler_memo is not null and src.spoiler_memo<>dst.spoiler_memo)
    then raise exception 'record_detail_conflict'; end if;
    update record_works set title_edited=true,collection_edited=true,dup_hint=false,
      rating=coalesce(dst.rating,src.rating),cover_path=coalesce(dst.cover_path,src.cover_path),
      review=coalesce(dst.review,src.review),one_liner=coalesce(dst.one_liner,src.one_liner),
      spoiler_memo=coalesce(dst.spoiler_memo,src.spoiler_memo)
      where id=dst.id;
    -- 반복 일정 연결도 옮김: 다음 회차부터 합친 작품으로 들어옴
    update record_work_series set work_id=dst.id where user_id=me and work_id=src.id;
    if src.source_series is not null then
      insert into record_work_series(user_id,series_id,work_id) values(me,src.source_series,dst.id)
      on conflict (user_id,series_id) do update set work_id=excluded.work_id;
    end if;
    update record_runs set work_id=dst.id where work_id=src.id;
    update record_plays set work_id=dst.id where work_id=src.id;
    delete from record_works where id=src.id;
  end if;
  return dst.id;
end $$;
revoke all on function public.records_regroup(uuid,uuid,uuid,text) from public,anon;
grant execute on function public.records_regroup(uuid,uuid,uuid,text) to authenticated;
commit;
