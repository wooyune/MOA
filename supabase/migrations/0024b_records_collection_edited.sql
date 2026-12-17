-- 나의 기록: 사용자가 직접 옮긴 작품은 수집이 원래 컬렉션으로 되돌리지 않게
-- records_sync는 "카테고리를 다른 컬렉션에 연결하면 손대지 않은 자동 작품을 따라 옮김"을 하는데,
-- 작품 상세 [컬렉션 옮기기]·컬렉션 [기록 옮기기]로 옮긴 작품까지 되돌려서 표시를 하나 둡니다.
alter table public.record_works add column if not exists collection_edited boolean not null default false;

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

