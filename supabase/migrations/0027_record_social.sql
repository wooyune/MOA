-- 고정 멤버는 개인 데이터다. 요청 및 응답 원본은 클라이언트에 개방하지 않는다.
begin;
create table public.record_groups(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references public.profiles on delete cascade,
 name text not null check(char_length(trim(name)) between 1 and 30),
 people jsonb not null check(jsonb_typeof(people)='array' and jsonb_array_length(people) between 1 and 30),
 unique(user_id,name)
);
alter table public.record_groups enable row level security;
revoke all on public.record_groups from public,anon,authenticated;
grant select,insert,update,delete on public.record_groups to authenticated;
create policy own_groups on public.record_groups for all to authenticated
 using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create trigger group_members before insert or update of people on public.record_groups
 for each row execute function public.validate_play_people();

-- 그룹과 회차의 지인 연결을 한 트랜잭션에서 변경한다. 중복 발생 시 둘 다 보존한다.
create or replace function public.records_link_contact(p_id text,p_target text,p_name text)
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
 update record_groups p set people=(
   select jsonb_agg(case when x->>'id'=p_id then x||jsonb_build_object('id',p_target,'name',p_name) else x end order by pos)
   from jsonb_array_elements(p.people) with ordinality t(x,pos)
 ) where p.user_id=auth.uid() and p.people @> jsonb_build_array(jsonb_build_object('id',p_id));
 return n;
end $$;

create schema record_private;
revoke all on schema record_private from public,anon,authenticated;
create table record_private.batches(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles on delete cascade,
 kind text not null check(kind in ('compare','share')),
 title text not null check(length(title) between 1 and 60),
 owner_answer text check(owner_answer in ('seen','new')),
 played date, precision_key text, start_min int, end_min int,
 recipients int not null check(recipients between 1 and 30),
 created timestamptz not null default now(),
 closed boolean not null default false
);
create index record_owner_time on record_private.batches(owner_id,created);
create table record_private.answers(
 batch uuid references record_private.batches on delete cascade,
 member uuid references public.profiles on delete cascade,
 friendship bigint not null references public.friendships on delete cascade,
 answer text check(answer in ('seen','new','declined','accepted','withdrawn')),
 primary key(batch,member)
);
create index record_inbox on record_private.answers(member);
create index record_relation on record_private.answers(friendship);
revoke all on all tables in schema record_private from public,anon,authenticated;
alter table record_private.batches enable row level security;
alter table record_private.answers enable row level security;

-- 상대방의 기록을 조회하지 않는다. 비교 응답 집계는 원래 인원이 모두 동의했을 때만 반환한다.
-- 친구를 끊거나 차단한 사람은 그 요청에서만 빠진다(active=false).
--  · 보낸 사람은 남은 사람과 함께 요청을 계속 보고 종료할 수 있다.
--  · 비교 요청은 집계가 원래 인원 기준이라, 한 명이라도 빠지면 요청 전체가 종료된다.
create function record_private.members(p_me uuid)
returns table(id uuid, member uuid, answer text, active boolean)
language sql stable security definer set search_path='' as $$
  select a.batch, a.member, a.answer,
    (f.id is not null and not exists(select from public.blocks x where
       (x.blocker=b.owner_id and x.blocked=a.member) or (x.blocker=a.member and x.blocked=b.owner_id)))
  from record_private.batches b
  join record_private.answers a on a.batch=b.id
  left join public.friendships f on f.id=a.friendship and f.status='accepted'
  where b.owner_id=p_me or exists(select from record_private.answers m where m.batch=b.id and m.member=p_me)
$$;
revoke all on function record_private.members(uuid) from public,anon,authenticated;

create function public.records_requests() returns jsonb language sql stable security definer set search_path='' as $$
 with st as (
   select * from record_private.members(auth.uid())
   where exists(select from public.user_settings u where u.user_id=auth.uid() and u.records_enabled)
 ), agg as (
   select id, count(*) filter(where active) as n_active,
     count(*) filter(where active and answer='accepted') as n_accepted,
     count(*) filter(where active and answer in ('new','seen')) as n_answered,
     count(*) filter(where active and answer='seen') as n_seen,
     coalesce(array_agg(member) filter(where active),'{}') as ids
   from st group by id
 ), outgoing as (
   select b.id,b.kind,b.title,b.played as date,b.precision_key as date_precision,b.start_min,b.end_min,b.created,
     (b.closed or (b.kind='compare' and g.n_active<b.recipients)) as closed,
     g.ids, b.recipients+1 as total, g.n_accepted as accepted,
     b.recipients-g.n_active as dropped,
     case when b.kind='compare' and not b.closed and g.n_active=b.recipients and g.n_answered=b.recipients
       then g.n_seen+(b.owner_answer='seen')::integer end as experienced
   from record_private.batches b join agg g on g.id=b.id
   where b.owner_id=auth.uid()
 ), incoming as (
   select b.id,b.owner_id,b.kind,b.title,b.played as date,b.precision_key as date_precision,b.start_min,b.end_min,b.created,
     s.answer,b.recipients+1 as total
   from st s join record_private.batches b on b.id=s.id join agg g on g.id=b.id
   where s.member=auth.uid() and s.active and not b.closed and s.answer is distinct from 'declined'
     and not (b.kind='compare' and g.n_active<b.recipients)
 )
 select jsonb_build_object(
   'outgoing',coalesce((select jsonb_agg(o order by created desc) from outgoing o),'[]'),
   'incoming',coalesce((select jsonb_agg(i order by created desc) from incoming i),'[]'))
$$;

create function public.records_send(p_kind text,p_ids uuid[],p_play uuid,p_title text,p_answer text,p_preview jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); v_title text; v_play public.record_plays; dest uuid; relation bigint; request_id uuid;
begin
 perform 1 from public.user_settings where user_id=me and records_enabled for update;
 if not found or coalesce(cardinality(p_ids),0) not between 1 and 30
   or p_kind is null or p_kind not in ('share','compare')
 then raise exception 'invalid request'; end if;
 if p_kind='share' then
   select p.* into strict v_play from public.record_plays p where p.id=p_play and p.user_id=me
     and p.status in ('confirmed','auto') and (p.date is null or p.date<=public.kst_today());
   select w.title into strict v_title from public.record_works w where w.id=v_play.work_id and w.user_id=me;
   if v_title is distinct from p_title or p_preview is distinct from
     jsonb_build_array(v_play.date,v_play.date_precision,v_play.start_min,v_play.end_min)
   then raise exception 'preview changed'; end if;
   p_answer:=null;
 else
   if coalesce(p_answer,'') not in ('new','seen') then raise exception 'answer required'; end if;
   v_title:=btrim(p_title);
 end if;
 if (select count(*) from record_private.batches where owner_id=me and created>now()-interval '1 day')>=30
 then raise exception 'too frequent'; end if;
 insert into record_private.batches(owner_id,kind,title,owner_answer,played,precision_key,start_min,end_min,recipients)
 values(me,p_kind,v_title,p_answer,v_play.date,v_play.date_precision,v_play.start_min,v_play.end_min,cardinality(p_ids))
 returning id into request_id;
 foreach dest in array p_ids loop
   select f.id into relation from public.friendships f where f.status='accepted'
     and ((f.requester=me and f.addressee=dest) or (f.addressee=me and f.requester=dest)) for share;
   if relation is null or dest=me or exists(select from public.blocks
     where (blocker=me and blocked=dest) or (blocked=me and blocker=dest))
   then raise exception 'friend required'; end if;
   if exists(select from record_private.answers a join record_private.batches b on b.id=a.batch
       where b.owner_id=me and a.member=dest and b.created>now()-interval '1 day'
       and lower(b.title)=lower(v_title) and b.kind=p_kind)
   then raise exception 'too frequent'; end if;
   insert into record_private.answers(batch,member,friendship) values(request_id,dest,relation);
 end loop;
 return request_id;
end $$;

create function public.records_respond(p_id uuid,p_action text,p_collection uuid default null,p_work uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); b record_private.batches; prev text; dest uuid;
begin
 if me is null or p_action is null then raise exception 'unauthorized'; end if;
 select * into strict b from record_private.batches where id=p_id and not closed
   and (owner_id=me or exists(select from record_private.answers where batch=p_id and member=me)) for update;
 if p_action='close' and b.owner_id=me then
   update record_private.batches set closed=true,owner_answer=null where id=p_id;
   if b.kind='compare' then update record_private.answers set answer=null where batch=p_id; end if;
   return;
 end if;
 select m.answer into strict prev from record_private.members(me) m where m.id=p_id and m.member=me and m.active;
 perform 1 from record_private.answers where batch=p_id and member=me for update;
 -- 비교 요청에서 누가 빠졌으면 요청 전체가 끝난 것 (집계가 원래 인원 기준)
 if b.kind='compare' and (select count(*) from record_private.members(me) m where m.id=p_id and m.active)<b.recipients
 then raise exception 'request closed' using errcode='no_data_found'; end if;
 if prev in ('declined','accepted') then raise exception 'already handled'; end if;
 if p_action='declined' or (b.kind='compare' and p_action in ('new','seen','withdrawn')) then
   update record_private.answers set answer=p_action where batch=p_id and member=me;
   return;
 end if;
 if b.kind<>'share' or p_action<>'accepted'
   or not exists(select from public.user_settings where user_id=me and records_enabled)
   or not exists(select from public.record_collections where id=p_collection and user_id=me)
 then raise exception 'invalid response'; end if;
 if p_work is null then
   insert into public.record_works(user_id,title,collection_id,title_edited) values(me,b.title,p_collection,true) returning id into dest;
 else
   select id into strict dest from public.record_works where user_id=me and collection_id=p_collection and id=p_work for update;
 end if;
 insert into public.record_plays(user_id,work_id,source_type,status,date,date_precision,start_min,end_min)
 values(me,dest,'shared','confirmed',b.played,b.precision_key,b.start_min,b.end_min);
 update record_private.answers set answer='accepted' where batch=p_id and member=me;
end $$;
revoke all on function public.records_requests(),public.records_send(text,uuid[],uuid,text,text,jsonb),public.records_respond(uuid,text,uuid,uuid)
 from public,anon,authenticated;
grant execute on function public.records_requests(),public.records_send(text,uuid[],uuid,text,text,jsonb),public.records_respond(uuid,text,uuid,uuid)
 to authenticated;

-- 전체 삭제 시 요청 · 동의까지 폐기한다. 수락한 상대방의 사본은 유지한다.
create or replace function public.records_delete_all() returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then raise exception 'not authenticated'; end if;
 delete from record_private.answers where member=me;
 delete from record_private.batches where owner_id=me;
 delete from public.record_groups where user_id=me;
 delete from public.record_plays where user_id=me;
 delete from public.record_runs where user_id=me;
 delete from public.record_works where user_id=me;
 delete from public.record_collection_links where user_id=me;
 delete from public.record_collections where user_id=me;
 delete from public.record_skips where user_id=me;
 update public.user_settings set records_enabled=false,records_paused_at=null,records_gaps='[]'::jsonb,records_synced_at=null
   where user_id=me;
end $$;
commit;
