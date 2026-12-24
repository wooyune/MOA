-- 0047: 운영자 통계 읽기 (Moa 2.0 2차). 읽기 함수 하나만. 0046 다음에 적용. 되돌리기는 supabase/rollback/0047.sql
-- 합계만 돌려줌. 회원·방 id와 닉네임, 제목은 답에 없음. 자료가 없는 값은 0이 아니라 null
create function public.admin_stats(p_days int) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  today date := public.kst_today();
  from_day date;
  from_at timestamptz;
  first_day date; -- 하루치가 처음 있는 날
  last_day date;  -- 마지막으로 정리한 날
  live boolean;   -- 오늘 0시부터 모으고 있는지
begin
  perform public._admin(false);
  if p_days is null or p_days not in (7, 30, 90) then raise exception 'invalid days' using errcode = '22023'; end if;
  from_day := today - p_days + 1;
  from_at := from_day::timestamp at time zone 'Asia/Seoul';
  select min(day), max(day) into first_day, last_day from public.stat_daily where metric = 'dau';
  live := exists (select 1 from public.feature_flags where key = 'stats' and level = 2 and changed_at < today::timestamp at time zone 'Asia/Seoul')
    and exists (select 1 from public.user_settings where terms_version >= 3 and terms_agreed_at < today::timestamp at time zone 'Asia/Seoul');

  return jsonb_build_object(
    'since', first_day,
    'until', last_day,
    'members', (select jsonb_build_object('total', count(*), 'joined', count(*) filter (where created_at >= from_at))
      from public.profiles where nickname is not null and public._outsider(id)),
    'active', jsonb_build_object(
      'today', case when live then (select count(*) from public.stat_days where day = today and public._outsider(user_id)) end,
      -- 밤 정리가 하루 늦어도 바로 앞 값은 보임. 더 오래되면 자료 없음
      'wau', (select num from public.stat_daily where metric = 'wau' and day = last_day and day >= today - 2),
      'mau', (select num from public.stat_daily where metric = 'mau' and day = last_day and day >= today - 2),
      -- 어제까지 p_days일. 오늘은 아직 끝나지 않아 뺌
      'days', (select jsonb_agg(jsonb_build_object('day', today - g, 'n', s.num) order by g desc)
        from generate_series(1, p_days) g left join public.stat_daily s on s.day = today - g and s.metric = 'dau')),
    'devices', (select case when count(*) = 3 then jsonb_object_agg(substr(metric, 5), num) end
      from public.stat_daily where metric in ('dev_mobile', 'dev_pc', 'dev_both') and day = last_day and day >= today - 2),
    -- 최근 90일에 관찰이 끝난 집단의 합
    'rates', (select jsonb_object_agg(m, (select case when count(*) > 0 then jsonb_build_object('num', sum(num), 'den', sum(den)) end
        from public.stat_daily where metric = m and day >= today - 90))
      from unnest(array['d7', 'd30', 'confirm14', 'second30', 'invite_host30', 'guest_signup30']) m),
    -- 14일 안 확정률과 같은 집단에서, 확정된 방만
    'confirmDays', (select case when count(*) > 0 then jsonb_build_object('n', count(*),
          'median', round((percentile_cont(0.5) within group (order by extract(epoch from r.first_confirmed_at - r.created_at)) / 86400)::numeric, 1)) end
      from public.stat_rooms r join public.stat_daily s on s.metric = 'confirm14' and s.day = (r.created_at at time zone 'Asia/Seoul')::date + 14 and s.day >= today - 90
      where not r.test and r.first_confirmed_at <= r.created_at + interval '14 days'),
    -- 남아 있는 방 + 모으기 시작한 뒤 지워진 방. 같은 방은 한 번만
    'rooms', (select jsonb_build_object('created', count(*),
        'online', count(*) filter (where mode = 'online'), 'offline', count(*) filter (where mode = 'offline'), 'unset', count(*) filter (where mode is null),
        'confirmed', case when first_day is not null then (select count(*) from public.stat_rooms where not test and first_confirmed_at >= from_at) end,
        'deleted', case when first_day is not null then (select count(*) from public.stat_rooms where not test and deleted_at >= from_at) end)
      from (select case when r.id is null then s.mode else r.meet_mode end as mode
        from public.rooms r full join public.stat_rooms s on s.room_id = r.id
        where coalesce(r.created_at, s.created_at) >= from_at and coalesce(not s.test, public._outsider(r.host_id))) x),
    'guests', case when first_day is not null then (select count(*) from public.stat_guests where not test and joined_at >= from_at) end,
    'records', jsonb_build_object(
      'on', (select count(*) from public.user_settings where records_enabled and public._outsider(user_id)),
      'has', (select count(distinct user_id) from public.record_plays where public._outsider(user_id)),
      'reviewed', (select count(*) from (select user_id from public.record_works where rating is not null or nullif(btrim(review), '') is not null or nullif(btrim(one_liner), '') is not null
        union select user_id from public.record_plays where nullif(btrim(review), '') is not null) u where public._outsider(user_id))),
    -- 확인할 일은 owner에게만
    'todo', case when public._ops_role() = 'owner' then jsonb_build_object(
      'fresh', (select count(*) from public.feedback where status = 'new'),
      'waiting', (select count(*) from public.feedback where want_reply and reply is null and status <> 'done'),
      'testing', (select count(*) from public.feature_flags where level = 1)) end);
end $$;
revoke all on function public.admin_stats(int) from public, anon, authenticated, service_role;
grant execute on function public.admin_stats(int) to authenticated;
