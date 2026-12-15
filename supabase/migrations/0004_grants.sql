-- 이 프로젝트는 표 권한이 기본으로 안 붙어서, 로그인한 사용자에게 직접 줍니다 (실제 접근은 RLS가 막음).
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on public.app_config from authenticated, anon;
