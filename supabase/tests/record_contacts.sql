begin;
do $$
declare
  me uuid:=gen_random_uuid(); c uuid; a uuid;
  orig text:='local:'||gen_random_uuid(); target text:='local:'||gen_random_uuid();
begin
  insert into auth.users(id,email,aud,role) values(me,me::text||'@records.test','authenticated','authenticated');
  set local role authenticated;
  perform set_config('request.jwt.claims',json_build_object('sub',me,'role','authenticated')::text,true);
  insert into record_collections(name) values('머미') returning id into c;
  insert into record_works(collection_id,title) values(c,'저택') returning id into a;
  insert into record_plays(work_id,source_type,date,people)
    select a,'manual',current_date-i,jsonb_build_array(jsonb_build_object('id',orig,'name','지인','role','gm'))
    from generate_series(1,2) i;
  if records_link_contact(orig,target,'병합')<>2 then raise exception 'missing contact'; end if;
  if exists(select from record_plays where people->0->>'id'<>target or people->0->>'role'<>'gm') then raise exception 'bad merge'; end if;
end $$;
rollback;

-- 같은 회차에 대상이 이미 있으면 한 줄로 합치고(대상 역할이 비면 지인 역할을 옮김), 실패하지 않음
begin;
do $$
declare
  me uuid:=gen_random_uuid(); c uuid; a uuid;
  orig text:='local:'||gen_random_uuid(); target text:='local:'||gen_random_uuid();
begin
  insert into auth.users(id,email,aud,role) values(me,me::text||'@records.test','authenticated','authenticated');
  set local role authenticated;
  perform set_config('request.jwt.claims',json_build_object('sub',me,'role','authenticated')::text,true);
  insert into record_collections(name) values('머미') returning id into c;
  insert into record_works(collection_id,title) values(c,'저택') returning id into a;
  insert into record_plays(work_id,source_type,date,people) values(a,'manual',current_date-1,
    jsonb_build_array(jsonb_build_object('id',orig,'name','지인','role','gm'),jsonb_build_object('id',target,'name','같은 사람','role',null)));
  if records_link_contact(orig,target,'같은 사람')<>1 then raise exception 'count'; end if;
  if (select jsonb_array_length(people) from record_plays)<>1 or (select people->0->>'role' from record_plays)<>'gm'
    then raise exception 'dup merge: %', (select people from record_plays); end if;
  raise notice 'record_contacts dup ok';
end $$;
rollback;
