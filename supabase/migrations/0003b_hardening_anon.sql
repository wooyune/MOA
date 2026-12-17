-- 실DB에 'hardening_anon'으로 적용돼 있던 것을 파일로 옮김 (0003 바로 뒤)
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
