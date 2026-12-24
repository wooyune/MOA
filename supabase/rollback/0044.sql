-- 0044 되돌리기: 의견 보내기를 없앰. 회원의 기존 표는 건드리지 않음(이미 간 답변 알림도 그대로)
-- 뒤 번호(0045~)를 적용했으면 그것부터 되돌림. 표를 지우면 되살릴 수 없으니 실행하기 전에 feedback을 내보내 둠
create or replace function public.ops_nightly() returns void language sql security definer set search_path = '' as $$
  delete from public.admin_log where at < now() - interval '1 year'
$$;
drop function public.admin_feedback_reply(bigint, text), public.admin_feedback_set(bigint, text, bigint), public.admin_feedback(text, bigint),
  public.my_feedback(), public.send_feedback(text, text, text, boolean, boolean), public._trim(text);
drop table public.feedback;
delete from public.feature_flags where key = 'feedback';
