-- 로그인하지 않은 사람(anon)이 모임방 만들기·등록 함수를 부를 수 없게 권한을 좁힘.
-- 두 함수는 안에서 로그인(create_room)·멤버(register_room)를 확인해서 지금도 막히지만,
-- 0015·0019에서 인자를 바꿔 다시 만들 때 PUBLIC 실행 권한이 기본으로 붙어 Supabase 보안 점검에 걸림.
revoke execute on function public.create_room(text, text, integer, date, date, integer, integer, integer, integer) from public, anon;
revoke execute on function public.register_room(uuid) from public, anon;
grant execute on function public.create_room(text, text, integer, date, date, integer, integer, integer, integer) to authenticated;
grant execute on function public.register_room(uuid) to authenticated;
