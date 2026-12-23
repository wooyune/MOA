-- 0042 되돌리기: 총원이 다 차야 추천 일정으로 확정 (0039와 같은 함수)
create or replace function public._room_complete(r public.rooms) returns boolean language sql stable set search_path = '' as $$
  select count(*) >= greatest(2, coalesce(r.capacity, count(*))) and bool_and(x.s is not null) from (
    select submitted_at s from public.room_members where room_id = r.id union all select submitted_at from public.room_guests where room_id = r.id) x
$$;
