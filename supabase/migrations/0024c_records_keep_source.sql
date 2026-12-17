-- 나의 기록: 원본 일정이 바뀌거나 지워져도 기록을 믿고 둘 수 있게
-- 1) 일정 날짜를 옮기면 회차도 같은 줄 그대로 옮김 (후기·참여자·별점이 따라가고, 새 자동 회차가 생기지 않음)
-- 2) [기록 남기기]는 원본과 연결을 끊고 직접 넣은 기록으로 바꿈 (다음 수집 때 다시 묻지 않음)
-- 3) 일정을 지울 때 그 일정의 기록을 남길지·지울지 고르게 함

-- 회차 원본 키 바꾸기: e:<묶음>:<옛 날짜> → e:<묶음>:<새 날짜>
-- 일정 편집(lib/data.ts updateEvent)이 날짜가 바뀌었을 때 부름. 기록이 없으면 아무것도 안 함
create or replace function public.records_move_occurrence(p_series uuid, p_from date, p_to date) returns int
language plpgsql security invoker set search_path = public as $$
declare
  me uuid := auth.uid();
  old_key text := 'e:' || p_series || ':' || p_from;
  new_key text := 'e:' || p_series || ':' || p_to;
  n int := 0;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if p_from = p_to then return 0; end if;
  -- 새 날짜에 이미 회차가 있으면(먼저 수집됨) 그 줄이 입력 없는 자동 기록일 때만 비우고 옮김
  delete from record_plays p
  where p.user_id = me and p.source_key = new_key and not _record_play_touched(p)
    and exists (select 1 from record_plays o where o.user_id = me and o.source_key = old_key);
  update record_plays set source_key = new_key, date = p_to, date_precision = 'day', source_gone = false
  where user_id = me and source_key = old_key
    and not exists (select 1 from record_plays o where o.user_id = me and o.source_key = new_key);
  get diagnostics n = row_count;
  -- 지운 작품의 키도 따라감 (옮긴 날에 다시 수집되지 않게)
  update record_skips set source_key = new_key
  where user_id = me and source_key = old_key
    and not exists (select 1 from record_skips k where k.user_id = me and k.source_key = new_key);
  return n;
end $$;

-- 원본이 없어진(또는 지울) 회차 정리
-- p_keep = true: 원본과 연결을 끊고 직접 넣은 기록으로 (같은 원본이 되살아나도 다시 수집하지 않음)
-- p_keep = false: 회차를 지우고, 회차가 하나도 안 남은 작품도 지움
create or replace function public.records_resolve_source(p_ids uuid[], p_keep boolean) returns int
language plpgsql security invoker set search_path = public as $$
declare
  me uuid := auth.uid();
  n int := 0;
  works uuid[];
begin
  if me is null then raise exception 'not authenticated'; end if;
  insert into record_skips (user_id, source_key)
    select me, p.source_key from record_plays p
    where p.user_id = me and p.id = any(p_ids) and p.source_key is not null
  on conflict do nothing;
  select array_agg(distinct work_id) into works from record_plays where user_id = me and id = any(p_ids);
  if p_keep then
    update record_plays set source_type = 'manual', source_key = null, source_event_id = null, source_room_id = null,
      source_gone = false, status = case when status = 'auto' then 'confirmed' else status end
    where user_id = me and id = any(p_ids) and source_type in ('event', 'meeting');
    get diagnostics n = row_count;
  else
    delete from record_plays where user_id = me and id = any(p_ids);
    get diagnostics n = row_count;
    delete from record_works w
    where w.user_id = me and w.id = any(coalesce(works, '{}'))
      and not exists (select 1 from record_plays p where p.work_id = w.id);
  end if;
  return n;
end $$;

revoke execute on function public.records_move_occurrence(uuid, date, date) from anon, public;
revoke execute on function public.records_resolve_source(uuid[], boolean) from anon, public;
grant execute on function public.records_move_occurrence(uuid, date, date) to authenticated;
grant execute on function public.records_resolve_source(uuid[], boolean) to authenticated;
