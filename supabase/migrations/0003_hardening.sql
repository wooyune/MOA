-- 안쪽에서만 쓰는 함수는 앱에서 직접 부르지 못하게 막습니다.
revoke execute on function public.notify(uuid, text, uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.dispatch_push() from public, anon, authenticated;

-- 로그인하지 않은 사람(anon)은 초대 링크 미리보기만 부를 수 있습니다.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and p.proname <> 'invite_preview'
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
revoke execute on function public.notify(uuid, text, uuid, uuid, jsonb) from authenticated;
revoke execute on function public.handle_new_user() from authenticated;
revoke execute on function public.dispatch_push() from authenticated;
revoke execute on function public._remove_member(uuid, uuid, boolean) from authenticated;
revoke execute on function public._cancel_confirm(uuid) from authenticated;
revoke execute on function public.run_jobs() from authenticated;
alter function public.kst_today() set search_path = public;
