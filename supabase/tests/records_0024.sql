-- 0024·0024b 기록 수집 점검 (T2·T3·T7~T10·T13, 직접 옮긴 작품). 실DB에 남지 않게 늘 rollback으로 끝남
-- 임시 사용자 2명을 만들어 시험하고 마지막 select로 결과를 봄
begin;
insert into auth.users (id, email, aud, role) values
 ('11111111-1111-1111-1111-111111111111','rt1@records.test','authenticated','authenticated'),
 ('22222222-2222-2222-2222-222222222222','rt2@records.test','authenticated','authenticated');
insert into rooms (id,name,game,playtime_min,range_start,range_end,host_id,confirmed_date,confirmed_start)
 values ('33333333-3333-3333-3333-333333333333','토요일 내전','롤',180,'2026-11-01','2026-12-31','11111111-1111-1111-1111-111111111111','2026-12-10',1200);
insert into room_members (room_id,user_id) values ('33333333-3333-3333-3333-333333333333','11111111-1111-1111-1111-111111111111'),('33333333-3333-3333-3333-333333333333','22222222-2222-2222-2222-222222222222');
create temp table res(n serial, k text, v jsonb);
grant all on res to authenticated; grant all on sequence res_n_seq to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
insert into categories (id,name,color) values ('c1111111-0000-0000-0000-000000000001','TRPG','purple'),('c2222222-0000-0000-0000-000000000002','방탈출','green');
insert into events (id,user_id,title,date,start_min,end_min,repeat_days,category_id) values
 ('e1111111-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','금요 캠페인','2026-11-20',1200,1380,'{5}','c1111111-0000-0000-0000-000000000001');
insert into events (id,user_id,title,date,start_min,end_min,all_day,category_id) values
 ('e2222222-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','미궁 탈출','2026-12-01',0,1440,true,'c2222222-0000-0000-0000-000000000002');
insert into events (id,user_id,title,date,start_min,end_min,category_id) values
 ('e3333333-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','원샷','2026-12-16',1320,1560,'c1111111-0000-0000-0000-000000000001'),
 ('e4444444-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','기본 약속','2026-12-05',600,700,null),
 ('e5555555-0000-0000-0000-000000000005','11111111-1111-1111-1111-111111111111','미래 원샷','2026-12-30',600,700,'c1111111-0000-0000-0000-000000000001');
insert into res(k,v) select 'series_default', to_jsonb((select bool_and(series_id=id) from events));
insert into res(k,v) select 'preview', records_preview(array['c1111111-0000-0000-0000-000000000001','c2222222-0000-0000-0000-000000000002']::uuid[], false, null)::jsonb;
insert into res(k,v) select 'enable', records_enable('[{"category_id":"c1111111-0000-0000-0000-000000000001","name":"TRPG"},{"category_id":"c2222222-0000-0000-0000-000000000002","name":"방탈출"}]', null)::jsonb;
select set_meeting_category('33333333-3333-3333-3333-333333333333','c1111111-0000-0000-0000-000000000001');
insert into res(k,v) select 'sync_meeting', records_sync(true)::jsonb;
insert into res(k,v) select 'sync_again_T2', records_sync(true)::jsonb;
insert into res(k,v) select 'throttle', records_sync(false)::jsonb;
insert into res(k,v) select 'plays1', (select jsonb_agg(jsonb_build_object('key',p.source_key,'w',w.title,'d',p.date,'s',p.start_min,'e',p.end_min) order by p.date) from record_plays p join record_works w on w.id=p.work_id);
-- T7 이 날만 고치기 (12-04 시간 바꿈)
update events set exceptions = '{2026-12-04}' where id='e1111111-0000-0000-0000-000000000001';
insert into events (user_id,title,date,start_min,end_min,category_id,series_id) values ('11111111-1111-1111-1111-111111111111','금요 캠페인','2026-12-04',1260,1410,'c1111111-0000-0000-0000-000000000001','e1111111-0000-0000-0000-000000000001');
-- T9 후기 쓴 회차 원본 삭제 (12-11 이 날만 삭제)
update record_plays set review='재밌었다' where source_key='e:e1111111-0000-0000-0000-000000000001:2026-12-11';
update events set exceptions = '{2026-12-04,2026-12-11}' where id='e1111111-0000-0000-0000-000000000001';
-- T10 입력 없는 원본 삭제
delete from events where id='e3333333-0000-0000-0000-000000000003';
insert into res(k,v) select 'sync_T7_T9_T10', records_sync(true)::jsonb;
insert into res(k,v) select 'plays2', (select jsonb_agg(jsonb_build_object('key',right(p.source_key,12),'d',p.date,'s',p.start_min,'gone',p.source_gone) order by p.date) from record_plays p);
-- T8 이후 전부: 12-04 이후 제목 바꿈 -> 새 일정 (같은 series)
update events set repeat_until='2026-11-26' where id='e1111111-0000-0000-0000-000000000001';
insert into events (user_id,title,date,start_min,end_min,repeat_days,category_id,series_id) values ('11111111-1111-1111-1111-111111111111','금요 캠페인 2부','2026-11-27',1200,1380,'{5}','c1111111-0000-0000-0000-000000000001','e1111111-0000-0000-0000-000000000001');
insert into res(k,v) select 'sync_T8', records_sync(true)::jsonb;
insert into res(k,v) select 'works_T8', (select jsonb_agg(jsonb_build_object('t',title,'n',(select count(*) from record_plays p where p.work_id=w.id))) from record_works w);
-- T3 제외 유지
update record_plays set status='excluded' where source_key='e:e1111111-0000-0000-0000-000000000001:2026-11-20';
delete from record_collection_links where category_id='c1111111-0000-0000-0000-000000000001';
insert into res(k,v) select 'sync_unlinked', records_sync(true)::jsonb;
insert into record_collection_links (category_id, collection_id) select 'c1111111-0000-0000-0000-000000000001', id from record_collections where name='TRPG';
insert into res(k,v) select 'sync_relinked', records_sync(true)::jsonb;
insert into res(k,v) select 'status_T3', (select jsonb_agg(jsonb_build_object('k',right(source_key,10),'st',status)) from record_plays where source_type='event');
-- 작품 삭제 후 다시 안 들어옴
select records_delete_work((select work_id from record_plays where source_key like 'e:e2222222%'));
insert into res(k,v) select 'sync_after_delete', records_sync(true)::jsonb;
-- 기본 카테고리 연결
insert into res(k,v) select 'enable_default', records_enable('[{"category_id":null,"name":"기본"}]', '2026-12-01')::jsonb;
insert into res(k,v) select 'collections', (select jsonb_agg(jsonb_build_object('n',name,'c',color,'def',link_default)) from record_collections);
-- 0024b 직접 옮긴 작품: 표시 없으면 수집이 연결 컬렉션으로 되돌리고, 표시 있으면 그대로 둠
update record_works set collection_id=(select id from record_collections where name='방탈출') where source_room='33333333-3333-3333-3333-333333333333';
select records_sync(true);
insert into res(k,v) select 'move_no_flag', to_jsonb((select k.name from record_works w join record_collections k on k.id=w.collection_id where w.source_room='33333333-3333-3333-3333-333333333333'));
update record_works set collection_id=(select id from record_collections where name='방탈출'), collection_edited=true where source_room='33333333-3333-3333-3333-333333333333';
select records_sync(true);
insert into res(k,v) select 'move_flag', to_jsonb((select k.name from record_works w join record_collections k on k.id=w.collection_id where w.source_room='33333333-3333-3333-3333-333333333333'));
-- 다른 사용자는 못 봄
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
insert into res(k,v) select 'rls_other', to_jsonb((select count(*) from record_plays) + (select count(*) from record_works));
with u as (update record_works set title='x' returning 1) insert into res(k,v) select 'rls_update', to_jsonb((select count(*) from u));
insert into res(k,v) select 'other_sync_disabled', records_sync(true)::jsonb;
reset role;
select n, k, v from res order by n;
rollback;
