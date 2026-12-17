-- 직접 등록한 지인만 일괄 연결한다. 잘못 연결한 회차는 개별 편집으로 분리할 수 있다.
begin;
create function public.records_link_contact(p_id text,p_target text,p_name text)
returns integer language plpgsql security invoker set search_path = public, pg_temp as $$
declare n integer;
begin
 if p_id not like 'local:%' or p_target=p_id then raise exception 'invalid contact'; end if;
 -- 이미 같은 회차에 대상이 있는 경우 역할을 잃지 않도록 먼저 정리하도록 한다.
 update record_plays p set people=(
   select jsonb_agg(case when x->>'id'=p_id then x||jsonb_build_object('id',p_target,'name',p_name) else x end order by pos)
   from jsonb_array_elements(p.people) with ordinality t(x,pos)
 ) where p.user_id=auth.uid() and p.people @> jsonb_build_array(jsonb_build_object('id',p_id));
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.records_link_contact(text,text,text) from public,anon;
grant execute on function public.records_link_contact(text,text,text) to authenticated;
commit;
