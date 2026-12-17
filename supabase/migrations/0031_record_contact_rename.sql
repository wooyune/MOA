-- 지인(local:) 이름 바꾸기: 내 모든 회차와 고정 멤버에서 한 번에 바꿈. 친구 이름은 프로필을 따라가서 바꾸지 않음.
create or replace function public._record_rename_people(p_people jsonb,p_id text,p_name text)
returns jsonb language sql immutable set search_path = public, pg_temp as $$
 select coalesce(jsonb_agg(case when x->>'id'=p_id then x||jsonb_build_object('name',p_name) else x end order by pos),'[]'::jsonb)
 from jsonb_array_elements(p_people) with ordinality t(x,pos)
$$;
revoke all on function public._record_rename_people(jsonb,text,text) from public,anon;
grant execute on function public._record_rename_people(jsonb,text,text) to authenticated;

create or replace function public.records_rename_contact(p_id text,p_name text)
returns integer language plpgsql security invoker set search_path = public, pg_temp as $$
declare n integer; v text := btrim(p_name);
begin
 if p_id not like 'local:%' then raise exception 'invalid contact'; end if;
 if char_length(v) not between 1 and 40 then raise exception 'invalid name'; end if;
 update record_plays p set people=public._record_rename_people(p.people,p_id,v)
 where p.user_id=auth.uid() and p.people @> jsonb_build_array(jsonb_build_object('id',p_id));
 get diagnostics n=row_count;
 update record_groups g set people=public._record_rename_people(g.people,p_id,v)
 where g.user_id=auth.uid() and g.people @> jsonb_build_array(jsonb_build_object('id',p_id));
 return n;
end $$;
revoke all on function public.records_rename_contact(text,text) from public,anon;
grant execute on function public.records_rename_contact(text,text) to authenticated;
