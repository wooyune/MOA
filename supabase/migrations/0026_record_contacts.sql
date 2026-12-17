-- 직접 등록한 지인만 일괄 연결한다. 잘못 연결한 회차는 개별 편집으로 분리할 수 있다.
begin;
-- 참여자 목록에서 지인(p_id)을 대상(p_target)으로 바꿈. 대상이 이미 있으면 한 줄로 합침
create or replace function public._record_link_people(p_people jsonb,p_id text,p_target text,p_name text)
returns jsonb language sql immutable set search_path = public, pg_temp as $$
 with src as (select x,pos from jsonb_array_elements(p_people) with ordinality t(x,pos)),
 local_role as (select x->>'role' as r from src where x->>'id'=p_id limit 1),
 has_target as (select exists(select from src where x->>'id'=p_target) as yes)
 select coalesce(jsonb_agg(
   case
     when x->>'id'=p_id then x||jsonb_build_object('id',p_target,'name',p_name)
     when x->>'id'=p_target and coalesce(x->>'role','')='' and (select r from local_role) is not null
       then x||jsonb_build_object('role',(select r from local_role))
     else x end order by pos),'[]'::jsonb)
 from src
 where not (x->>'id'=p_id and (select yes from has_target))
$$;

create function public.records_link_contact(p_id text,p_target text,p_name text)
returns integer language plpgsql security invoker set search_path = public, pg_temp as $$
declare n integer;
begin
 if p_id not like 'local:%' or p_target=p_id then raise exception 'invalid contact'; end if;
  -- 같은 회차에 대상이 이미 있으면 지인 줄은 빼고, 대상의 역할이 비어 있으면 지인의 역할을 옮긴다.
 update record_plays p set people=public._record_link_people(p.people,p_id,p_target,p_name)
 where p.user_id=auth.uid() and p.people @> jsonb_build_array(jsonb_build_object('id',p_id));
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.records_link_contact(text,text,text) from public,anon;
grant execute on function public.records_link_contact(text,text,text) to authenticated;
commit;
