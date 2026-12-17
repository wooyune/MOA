-- 비공개 회차에만 참여자를 기록한다. 계정이나 친구 관계를 수정하지 않는다.
begin;
alter table public.record_plays add column people jsonb not null default '[]'::jsonb
  check (jsonb_typeof(people)='array' and jsonb_array_length(people)<=100),
  add column campaign text check (char_length(campaign) between 1 and 30);
alter table public.record_works add constraint record_cover_size
  check (cover_path is null or octet_length(cover_path)<=65536) not valid;

create function public.validate_play_people() returns trigger
language plpgsql security invoker set search_path = public, pg_temp as $$
declare p jsonb; seen text[] := '{}'; who uuid;
begin
  for p in select value from jsonb_array_elements(new.people) loop
    if jsonb_typeof(p) is distinct from 'object'
      or jsonb_typeof(p->'name') is distinct from 'string'
      or char_length(trim(p->>'name')) not between 1 and 40
      or coalesce(p->>'role','') not in ('','player','gm','sub_gm','watch','etc')
      or p->>'id' is null or p->>'id'=any(seen)
    then raise exception 'invalid participant'; end if;
    seen:=array_append(seen,p->>'id');
    who:=replace(p->>'id','local:','')::uuid;
    if p->>'id' = 'local:'||who::text then continue; end if;
    if p->>'id' <> who::text or who=new.user_id or not (
      exists (select from friendships where status='accepted' and
        ((requester=new.user_id and addressee=who) or (addressee=new.user_id and requester=who)))
      or (tg_op='UPDATE' and old.people @> jsonb_build_array(jsonb_build_object('id',who)))
    ) then raise exception 'invalid friend'; end if;
  end loop;
  return new;
end $$;
revoke execute on function public.validate_play_people() from public,anon,authenticated;
create trigger validate_play_people before insert or update of people on public.record_plays
for each row execute function public.validate_play_people();

create or replace function public._record_play_touched(p record_plays) returns boolean
language sql stable set search_path = public as $$
  select p.status <> 'auto' or p.time_edited or p.role is not null or p.character is not null
      or p.memo is not null or p.review is not null or p.seq_override is not null or p.run_id is not null
      or p.people <> '[]'::jsonb or p.campaign is not null
$$;

-- 회차와 원본 키를 그대로 이동. 양쪽에 작품별 입력이 있으면 조용히 덮어쓰지 않는다.
create function public.records_regroup(p_from uuid, p_to uuid, p_split uuid default null, p_title text default null)
returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare src record_works; dst record_works; me uuid := auth.uid();
begin
  perform 1 from user_settings where user_id=me for update;
  select * into strict src from record_works where user_id=me and id=p_from for update;
  if p_split is not null then
    if not exists(select from record_plays where work_id=src.id and id<>p_split and status in ('auto','confirmed'))
      then raise exception 'cannot split last play'; end if;
    insert into record_works(collection_id,title,title_edited,collection_edited)
      values(src.collection_id,btrim(p_title),true,true) returning * into dst;
    update record_plays set work_id=dst.id,run_id=null where user_id=me and work_id=src.id and id=p_split;
    if not found then raise exception 'missing play'; end if;
  else
    select * into strict dst from record_works where user_id=me and id=p_to and id<>src.id for update;
    if (src.rating is not null and dst.rating is not null and src.rating<>dst.rating)
       or (src.cover_path is not null and dst.cover_path is not null and src.cover_path<>dst.cover_path)
       or (src.review is not null and dst.review is not null and src.review<>dst.review)
       or (src.one_liner is not null and dst.one_liner is not null and src.one_liner<>dst.one_liner)
       or (src.spoiler_memo is not null and dst.spoiler_memo is not null and src.spoiler_memo<>dst.spoiler_memo)
    then raise exception 'record_detail_conflict'; end if;
    update record_works set title_edited=true,collection_edited=true,dup_hint=false,
      rating=coalesce(dst.rating,src.rating),cover_path=coalesce(dst.cover_path,src.cover_path),
      review=coalesce(dst.review,src.review),one_liner=coalesce(dst.one_liner,src.one_liner),
      spoiler_memo=coalesce(dst.spoiler_memo,src.spoiler_memo)
      where id=dst.id;
    update record_runs set work_id=dst.id where work_id=src.id;
    update record_plays set work_id=dst.id where work_id=src.id;
    delete from record_works where id=src.id;
  end if;
  return dst.id;
end $$;
revoke all on function public.records_regroup(uuid,uuid,uuid,text) from public,anon;
grant execute on function public.records_regroup(uuid,uuid,uuid,text) to authenticated;
commit;
