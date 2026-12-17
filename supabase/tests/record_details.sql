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

-- 합친 작품이 반복 일정의 다음 회차도 받음 (캠페인을 다른 작품에 합친 뒤 2회차가 다시 갈라지지 않게)
begin;
do $$
declare
  me uuid := gen_random_uuid(); cat uuid := gen_random_uuid(); ev uuid := gen_random_uuid();
  d0 date := current_date - 20; target uuid; auto_w uuid; n int;
begin
  insert into auth.users(id, email, aud, role) values (me, me || '@records.test', 'authenticated', 'authenticated');
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  insert into categories(id, name, color) values (cat, 'TRPG', 'purple');
  -- 매주 반복이지만 아직 1회차만 끝남(2회차는 repeat_until을 늘려 나중에 끝나게)
  insert into events(id, user_id, title, date, start_min, end_min, repeat_days, repeat_until, category_id)
    values (ev, me, '캠페인 자동 이름', d0, 600, 700, array[extract(dow from d0)::int], d0, cat);
  perform records_enable(jsonb_build_array(jsonb_build_object('category_id', cat, 'name', 'TRPG')), null);
  perform records_sync(true);
  select work_id into auto_w from record_plays where source_key like 'e:' || ev || ':%';
  insert into record_works(collection_id, title) select collection_id, '내 캠페인' from record_works where id = auto_w returning id into target;
  perform records_regroup(auto_w, target);
  update events set repeat_until = d0 + 7 where id = ev;
  perform records_sync(true);
  select count(*) into n from record_plays where work_id = target;
  if n <> 2 then raise exception 'merged series split again: % plays in target', n; end if;
  if (select count(*) from record_works) <> 1 then raise exception 'extra work created'; end if;
  -- 표지는 내 폴더 경로만
  begin
    update record_works set cover_path = 'data:image/jpeg;base64,AAAA' where id = target;
    raise exception 'data url allowed';
  exception when check_violation then null; end;
  update record_works set cover_path = me || '/' || target || '-1765000000000.jpg' where id = target;
  raise notice 'record_details merge ok';
end $$;
rollback;
