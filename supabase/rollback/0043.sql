-- 0043 되돌리기: 운영자 권한·기능 공개·작업 기록을 없앰. 회원의 기존 표는 건드리지 않음
-- 뒤 번호(0044~)를 적용했으면 그것부터 되돌림.
-- 표를 지우면 되살릴 수 없으니, 실행하기 전에 app_admins · admin_log · feature_flags · feature_testers를 내보내 둠
select cron.unschedule('moa-ops-nightly');
drop function public.admin_logs(bigint), public.admin_tester(text, boolean), public.admin_set_flag(text, int), public.admin_flags(),
  public.my_features(), public.admin_state(), public.ops_nightly(), public._outsider(uuid), public._feature(text, uuid),
  public._log(text, text), public._admin(boolean), public._ops_role();
drop table public.feature_testers, public.feature_flags, public.admin_log, public.app_admins;
