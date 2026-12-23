-- 기간 일정: 여러 날에 걸친 하나의 일정. 0037 다음에 적용
-- period_end_min = 시작 날짜 0시부터 끝까지의 분. null이면 지금까지의 일정(하루, 자정 넘김, 반복)과 완전히 같음
-- 예: 7/20 14:00 ~ 7/23 18:00 = start_min 840, end_min 1440, period_end_min 3*1440+1080
-- 기존 end_min은 첫날 끝(1440)으로 두어, 옛 화면에서도 첫날 일정으로는 보이고 시간을 잘못 고치면 저장이 막힘
alter table public.events add column period_end_min int;
alter table public.events add constraint events_period_check check (period_end_min is null or coalesce(
  period_end_min % 30 = 0 and period_end_min <= 366 * 1440 and end_min = 1440 and kind = 'personal' and coalesce(cardinality(repeat_days), 0) = 0
  and case when all_day then period_end_min >= 2880 and period_end_min % 1440 = 0 else period_end_min - start_min > 1440 end, false));

-- 기간 일정이 p_from~p_to 가운데 하루마다 차지하는 시간. 끝이 00:00이면 그날은 나오지 않음
create function public._period_days(e public.events, p_from date, p_to date) returns table (d date, s int, e int)
language sql immutable set search_path = '' as $$
  select ($1).date + i, case when i = 0 then ($1).start_min else 0 end, least(($1).period_end_min - i * 1440, 1440)
  from generate_series(greatest(0, p_from - ($1).date), least((($1).period_end_min - 1) / 1440, p_to - ($1).date)) i
  where ($1).period_end_min is not null
$$;
revoke execute on function public._period_days(public.events, date, date) from public, anon, authenticated;

-- 방 계산 (0037 정의 + 기간 일정)
create or replace function public._busy_of(p_room uuid, p_user uuid) returns jsonb language sql stable set search_path = '' as $$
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
    where e.user_id = p_user and e.period_end_min is null and (e.scope_room_id is null or e.scope_room_id = p_room) and e.meeting_room_id is distinct from p_room
      and (not e.all_day or e.blocks_day) and e.date <= r.range_end + 1
      and (coalesce(cardinality(e.repeat_days), 0) > 0 or e.date >= r.range_start - 1)
  ),
  -- 기간 일정은 그날 몫의 조각으로 나눠 보냄: 옛 화면·게스트 화면도 고치지 않고 똑같이 계산됨
  pd as (
    select e.id, e.kind, x.d, x.s, x.e
    from r, m, public.events e
      cross join lateral public._period_days(e, r.range_start - 1, r.range_end + 1) x
      left join public.response_days t on t.room_id = p_room and t.user_id = p_user and t.date = x.d
    where e.user_id = p_user and (e.scope_room_id is null or e.scope_room_id = p_room) and (not e.all_day or e.blocks_day)
      and (e.scope_room_id is not null or (case when t.pinned then t.apply_events else m.apply_events end
        and not coalesce(t.keep @> jsonb_build_array(jsonb_build_object('id', e.id, 'date', x.d, 's', x.s, 'e', x.e)), false)))
  )
  select jsonb_build_object('user_id', p_user,
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'date', date, 'start_min', start_min, 'end_min', end_min,
        'repeat_days', repeat_days, 'repeat_until', repeat_until, 'exceptions', case when rep then exceptions || skip else exceptions end) order by date, id)
      from ev where rep or not (date = any(skip))), '[]')
      || coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'date', d, 'start_min', s, 'end_min', e,
        'repeat_days', null, 'repeat_until', null, 'exceptions', '[]'::jsonb) order by d, id) from pd), '[]'),
    'day_offs', coalesce((select jsonb_agg(date order by date) from public.response_days, r where room_id = p_room and user_id = p_user and state = 'off'
      and date between r.range_start - 1 and r.range_end + 1), '[]'),
    'unset', coalesce((select jsonb_agg(date order by date) from public.response_days where room_id = p_room and user_id = p_user and state = 'unset'), '[]'))
$$;

-- 일정 예외: 기간 일정은 그날 겹치는 시간으로 확인
create or replace function public._check_keep(p_user uuid, p_keep jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare k record; out jsonb := '[]';
begin
  for k in select * from jsonb_to_recordset(coalesce(p_keep, '[]')) t(id uuid, date date, s int, e int) loop
    perform 1 from public.events v where v.id = k.id and v.user_id = p_user and v.kind = 'personal' and case when v.period_end_min is not null then exists (select 1 from public._period_days(v, k.date, k.date) x where x.s = k.s and x.e = k.e)
      when v.start_min <> k.s or v.end_min <> k.e then false when coalesce(cardinality(v.repeat_days), 0) = 0 then v.date = k.date else k.date >= v.date and k.date <= coalesce(v.repeat_until, k.date)
        and extract(dow from k.date)::int = any(v.repeat_days) and not k.date = any(v.exceptions) end;
    if not found then raise exception '그사이 일정이 바뀌었어요. 다시 확인해 주세요'; end if;
    out := out || jsonb_build_array(jsonb_build_object('id', k.id, 'date', k.date, 's', k.s, 'e', k.e));
  end loop;
  return out;
end $$;

-- 자동 반영 영향 미리 보기
create or replace function public.preview_apply_events() returns table (room_id uuid, name text, follows boolean, days int, pinned int)
language sql stable security definer set search_path = '' as $$
  select r.id, r.name, m.linked_at is not null,
    (select count(distinct a.date)::int from public.availability a join public.events e on e.user_id = a.user_id and e.kind = 'personal' and e.scope_room_id is null and (not e.all_day or e.blocks_day)
      cross join generate_series(-1, 1) z
      cross join lateral (
        select e.start_min as s, e.end_min as t where e.period_end_min is null
          and case when coalesce(cardinality(e.repeat_days), 0) = 0 then e.date = a.date + z else a.date + z >= e.date and a.date + z <= coalesce(e.repeat_until, a.date + z)
            and extract(dow from a.date + z)::int = any(e.repeat_days) and not a.date + z = any(e.exceptions) end
        union all select p.s, p.e from public._period_days(e, a.date + z, a.date + z) p) w
      where a.room_id = r.id and a.user_id = m.user_id and a.date >= public.kst_today() and m.linked_at is not null
        and w.s + z * 1440 < a.end_min and w.t + z * 1440 > a.start_min
        and not exists (select 1 from public.response_days t where t.room_id = r.id and t.user_id = a.user_id and t.date = a.date and (t.pinned or t.state = 'off'
          or t.keep @> jsonb_build_array(jsonb_build_object('id', e.id, 'date', a.date + z, 's', w.s, 'e', w.t))))),
    (select count(*)::int from public.response_days t where t.room_id = r.id and t.user_id = m.user_id and t.pinned)
  from public.rooms r join public.room_members m on m.room_id = r.id
  where m.user_id = auth.uid() and m.submitted_at is not null and r.confirmed_date is null and r.ended_at is null order by r.created_at
$$;

-- 친구 캘린더: 공개 범위는 그대로, 끝나는 때만 더 보냄
create or replace function public.friend_calendar(p_friend uuid)
 returns json
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  vis text;
begin
  if not is_friend(p_friend) then raise exception 'not a friend'; end if;
  select visibility into vis from user_settings where user_id = p_friend;
  if vis = 'private' then
    return json_build_object('visibility', vis, 'events', '[]'::json, 'day_offs', '[]'::json);
  end if;
  return json_build_object(
    'visibility', vis,
    'events', (select coalesce(json_agg(json_build_object(
        'id', id, 'kind', kind, 'title', case when vis = 'title' then title end,
        'date', date, 'start_min', start_min, 'end_min', end_min, 'period_end_min', period_end_min, 'all_day', all_day, 'blocks_day', blocks_day,
        'repeat_days', repeat_days, 'repeat_until', repeat_until, 'exceptions', exceptions)), '[]'::json)
      from events where user_id = p_friend and scope_room_id is null),
    'day_offs', (select coalesce(json_agg(date), '[]'::json) from day_offs where user_id = p_friend)
  );
end $function$;

-- 기록: 한 기간 = 회차 1개, 다 끝난 뒤에. 전체 경과 시간은 플레이타임으로 넣지 않음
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
         case when o.all_day or o.period_end_min is not null then null else o.start_min end,
         case when o.all_day or o.period_end_min is not null then null else o.end_min end
  from occ o, gaps
  where _kst_at(o.od, coalesce(o.period_end_min, o.end_min)) < now() and not _records_in_gap(gaps.g, o.od)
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
    -- 끝난 기간 일정을 다시 늘려 진행 중이 됐으면, 감상을 쓴 회차는 "원본이 지워짐"으로 보지 않음
    and not (_record_play_touched(p) and exists (select 1 from events e where e.id = p.source_event_id and e.user_id = me
      and e.period_end_min is not null and p.source_key = 'e:' || e.series_id || ':' || e.date and _kst_at(e.date, e.period_end_min) >= now()))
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
