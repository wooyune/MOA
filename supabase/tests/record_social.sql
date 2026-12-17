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
