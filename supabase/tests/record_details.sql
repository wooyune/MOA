-- 0025 이후 로컬 전용
begin;
do $$
declare
  me uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid();
  c uuid; a uuid; b uuid; p uuid; tag jsonb;
begin
  insert into auth.users(id,email,aud,role)
    select id,id::text||'@records.test','authenticated','authenticated' from unnest(array[me,other_id]) t(id);
  insert into friendships(requester,addressee,status) values(me,other_id,'accepted');
  set local role authenticated;
  perform set_config('request.jwt.claims',json_build_object('sub',me,'role','authenticated')::text,true);
  insert into record_collections(name) values('머미') returning id into c;
  insert into record_works(collection_id,title,rating) values(c,'저택',4) returning id into a;
  insert into record_works(collection_id,title,rating) values(c,'다른 저택',5) returning id into b;
  tag:=jsonb_build_array(jsonb_build_object('id',other_id,'name','친구','role','gm'));
  insert into record_plays(work_id,source_type,date,people) values(a,'manual',current_date-2,tag) returning id into p;
  insert into record_plays(work_id,source_type,date) values(b,'manual',current_date-1);
  begin
    update record_plays set people=tag||tag where id=p;
    raise exception 'duplicate allowed';
  exception when others then if sqlerrm<>'invalid participant' then raise; end if; end;
  begin
    perform records_regroup(a,b);
    raise exception 'overwritten';
  exception when others then if sqlerrm<>'record_detail_conflict' then raise; end if; end;
  update record_works set rating=null where id=b;
  perform records_regroup(a,b);
  if (select count(*) from record_plays where work_id=b)<>2 then raise exception 'merge'; end if;
  a:=records_regroup(b,null,p,'분리');
  if not exists(select from record_plays where id=p and work_id=a and people=tag) then raise exception 'split'; end if;
  perform set_config('request.jwt.claims',json_build_object('sub',other_id,'role','authenticated')::text,true);
  if exists(select from record_plays where id=p) then raise exception 'leak'; end if;
end $$;
rollback;
