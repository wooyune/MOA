-- 0042: 정한 인원(총원)이 덜 차도, 들어와 있는 사람(회원 + 게스트)이 모두 응답했으면 추천 일정으로 확정할 수 있음
-- 이누 요청 2026-12-23. 함수 하나만 바뀌고 저장된 값은 그대로. 되돌리기는 supabase/rollback/0042.sql
-- 혼자인 방, 응답 안 한 사람이 있는 방은 전과 같이 안 됨. confirm_room만 이 함수를 씀
create or replace function public._room_complete(r public.rooms) returns boolean language sql stable set search_path = '' as $$
  select count(*) >= 2 and bool_and(x.s is not null) from (
    select submitted_at s from public.room_members where room_id = r.id union all select submitted_at from public.room_guests where room_id = r.id) x
$$;
