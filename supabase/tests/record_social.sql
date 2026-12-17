-- 로컬 테스트 전용. 세 계정, 비공개 그룹, 동의·철회, 수락·재수락, 차단과 삭제.
begin;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); x uuid:=gen_random_uuid();
 ca uuid; cb uuid; w uuid; p uuid; req uuid; cmp uuid; j jsonb; result jsonb;
begin
 insert into auth.users(id,email,aud,role)
   select id,id::text||'@records.test','authenticated','authenticated' from unnest(array[a,b,x]) t(id);
 update user_settings set records_enabled=true where user_id in (a,b,x);
 insert into friendships(requester,addressee,status) values(a,b,'accepted');
 set local role authenticated;
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
 insert into record_groups(name,people) values('월요팟',jsonb_build_array(jsonb_build_object('id','local:'||x,'name','지인','role','gm')));
 perform records_link_contact('local:'||x,b::text,'친구');
 if not exists(select from record_groups where name='월요팟' and people->0->>'id'=b::text) then raise exception 'stale group'; end if;
 insert into record_groups(name,people) values('목요팟',jsonb_build_array(jsonb_build_object('id',b,'name','친구','role','gm')));
 insert into record_collections(name) values('머미') returning id into ca;
 insert into record_works(collection_id,title,rating,spoiler_memo) values(ca,'안개',5,'SECRET') returning id into w;
 insert into record_plays(work_id,source_type,date,start_min,end_min,review,character) values(w,'manual',current_date-1,1230,1470,'SECRET','SECRET') returning id into p;
 begin
   perform records_send('share',array[x],p,'안개',null,jsonb_build_array(current_date-1,'day',1230,1470));
   raise exception 'unrelated recipient';
 exception when others then if sqlerrm<>'friend required' then raise; end if; end;
 begin
   perform records_send('share',array[b],p,'안개',null,jsonb_build_array(current_date-1,'day',1200,1470));
   raise exception 'stale preview allowed';
 exception when others then if sqlerrm<>'preview changed' then raise; end if; end;
 req:=records_send('share',array[b],p,'안개',null,jsonb_build_array(current_date-1,'day',1230,1470));
 cmp:=records_send('compare',array[b],null,'별','new',null);
 begin
   perform records_send('share',array[b],p,'안개',null,jsonb_build_array(current_date-1,'day',1230,1470));
   raise exception 'repeated';
 exception when others then if sqlerrm<>'too frequent' then raise; end if; end;
 if exists(select from jsonb_array_elements(records_requests()->'outgoing') o where o->>'experienced' is not null)
 then raise exception 'unknown counted'; end if;
 perform set_config('request.jwt.claims',json_build_object('sub',x,'role','authenticated')::text,true);
 if records_requests()<>'{"incoming":[],"outgoing":[]}'::jsonb then raise exception 'unrelated visible'; end if;
 begin
   perform records_respond(cmp,'seen');
   raise exception 'forgery';
 exception when no_data_found then null; end;
 begin
   perform 1 from record_private.answers;
   raise exception 'raw access';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true);
 if exists(select from record_groups) or exists(select from record_plays) then raise exception 'premature copy'; end if;
 assert (select count(*)=2 from notifications where type='record_request' and actor_id=a);
 assert not exists(select from notifications where type='record_request' and (data - 'actor_name') not in ('{"kind":"compare"}'::jsonb,'{"kind":"share"}'::jsonb));
 j:=records_requests()->'incoming';
 if jsonb_array_length(j)<>2 or j::text like '%SECRET%' or j::text like '%rating%' or j::text like '%owner_answer%'
 then raise exception 'private data'; end if;
 perform records_respond(cmp,'new');
 begin
   perform records_respond(req,'accepted',ca);
   raise exception 'foreign collection';
 exception when others then if sqlerrm<>'invalid response' then raise; end if; end;
 insert into record_collections(name) values('저장') returning id into cb;
 perform records_respond(req,'accepted',cb);
 begin
   perform records_respond(req,'accepted',cb);
   raise exception 'duplicate';
 exception when others then if sqlerrm<>'already handled' then raise; end if; end;
 if (select count(*) from record_plays)<>1 or not exists(select from record_plays where source_type='shared' and end_min=1470 and review is null and character is null)
 then raise exception 'bad copy'; end if;
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
 select o into result from jsonb_array_elements(records_requests()->'outgoing') o where o->>'id'=cmp::text;
 if (result->>'experienced')::int is distinct from 0 or result ? 'answer' then raise exception 'wrong aggregate'; end if;
 perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true);
 perform records_respond(cmp,'withdrawn');
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
 if exists(select from jsonb_array_elements(records_requests()->'outgoing') o where o->>'experienced' is not null)
 then raise exception 'withdrawal'; end if;
 perform records_respond(cmp,'close');
 perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true);
 begin
   perform records_respond(cmp,'new');
   raise exception 'closed request';
 exception when no_data_found then null; end;
 perform block_user(a);
 if records_requests()->'incoming'<>'[]'::jsonb then raise exception 'blocked'; end if;
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
 perform records_delete_all();
 if exists(select from record_groups) then raise exception 'group remained'; end if;
 perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true);
 if (select count(*) from record_plays)<>1 then raise exception 'accepted copy deleted'; end if;
end $$;
rollback;

-- 여러 명에게 보낸 요청: 한 명이 차단해도 보낸 사람은 요청을 보고 끝낼 수 있고,
-- 공유는 남은 사람만 계속 받을 수 있으며, 비교는 요청 전체가 끝남
begin;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 col uuid; w uuid; p uuid; req uuid; cmp uuid; o jsonb;
begin
 insert into auth.users(id,email,aud,role)
   select id,id::text||'@records.test','authenticated','authenticated' from unnest(array[a,b,c]) t(id);
 update user_settings set records_enabled=true where user_id in (a,b,c);
 insert into friendships(requester,addressee,status) values(a,b,'accepted'),(a,c,'accepted');
 set local role authenticated;
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
 insert into record_collections(name) values('머미') returning id into col;
 insert into record_works(collection_id,title) values(col,'안개') returning id into w;
 insert into record_plays(work_id,source_type,date) values(w,'manual',current_date-1) returning id into p;
 req:=records_send('share',array[b,c],p,'안개',null,jsonb_build_array(current_date-1,'day',null,null));
 cmp:=records_send('compare',array[b,c],null,'별','new',null);
 -- b가 a를 차단
 perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true);
 perform block_user(a);
 -- 보낸 사람: 두 요청이 그대로 보이고, 빠진 사람 수가 나옴
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
 if jsonb_array_length(records_requests()->'outgoing')<>2 then raise exception 'sender lost requests: %', records_requests(); end if;
 select x into o from jsonb_array_elements(records_requests()->'outgoing') x where x->>'id'=req::text;
 if (o->>'dropped')::int<>1 or (o->>'closed')::boolean or jsonb_array_length(o->'ids')<>1 then raise exception 'share state: %', o; end if;
 select x into o from jsonb_array_elements(records_requests()->'outgoing') x where x->>'id'=cmp::text;
 if not (o->>'closed')::boolean or o->>'experienced' is not null then raise exception 'compare should close: %', o; end if;
 -- 남은 c: 공유는 받을 수 있고 비교는 안 보이며 응답도 안 됨
 perform set_config('request.jwt.claims',json_build_object('sub',c,'role','authenticated')::text,true);
 if jsonb_array_length(records_requests()->'incoming')<>1 then raise exception 'c incoming: %', records_requests(); end if;
 begin
   perform records_respond(cmp,'seen');
   raise exception 'closed compare answered';
 exception when no_data_found then null; end;
 insert into record_collections(name) values('받은 기록') returning id into col;
 perform records_respond(req,'accepted',col);
 -- 보낸 사람은 공유 요청을 끝낼 수 있음
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
 perform records_respond(req,'close');
 select x into o from jsonb_array_elements(records_requests()->'outgoing') x where x->>'id'=req::text;
 if not (o->>'closed')::boolean or (o->>'accepted')::int<>1 then raise exception 'close: %', o; end if;
 raise notice 'record_social multi ok';
end $$;
rollback;
