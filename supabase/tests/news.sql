-- 로컬 테스트 전용. 새 소식(0045): 안 읽은 수 · 게시와 내리기 · 임시 저장이 새지 않는지 · 기존 설정 보존. 끝에 rollback
begin;
create temp table who(name text primary key, id uuid default gen_random_uuid(), aal text default 'aal1');
insert into who(name, aal) values ('a','aal1'),('b','aal1'),('owner','aal2'),('viewer','aal2');
grant select on who to anon, authenticated;
insert into auth.users(id,email,aud,role) select id, name||'@news.test','authenticated','authenticated' from who;
update public.profiles p set nickname='소식'||w.name, tag='0001' from who w where w.id=p.id;
insert into public.app_admins(user_id, role) select id, name from who where name in ('owner','viewer');
insert into public.feature_testers(user_id) select id from who where name='b';
create function pg_temp.act(p text) returns void language sql as $$
  select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role','authenticated','aal', aal)::text from who where name=p), true) $$;
create function pg_temp.fails(p text, p_state text) returns void language plpgsql as $$
begin
  execute p;
  raise exception 'allowed: %', p using errcode='P0999';
exception when others then
  if sqlstate <> p_state then raise exception '% → % (%)', p, sqlstate, sqlerrm; end if; end $$;
create function pg_temp.settings_hash() returns text language sql as $$
  select md5(string_agg((to_jsonb(s) - 'news_seen_at')::text, '|' order by user_id)) from public.user_settings s $$;

-- 1. 이미 가입한 회원이 있는 DB에 적용: 다른 설정은 그대로, 예전 소식은 새 글이 아님
update public.user_settings set routine='[{"days":[1],"start":600,"end":900}]', notify='{"reminder":false}', default_category_name='내 것' where user_id=(select id from who where name='a');
create temp table before as select pg_temp.settings_hash() h, (select md5(string_agg(p::text,'|' order by id)) from public.profiles p) p;
\ir ../rollback/0046.sql
\ir ../rollback/0045.sql
do $$ begin
  assert to_regclass('public.announcements') is null and not exists(select 1 from information_schema.columns where table_name='user_settings' and column_name='news_seen_at');
  assert not exists(select 1 from public.feature_flags where key='news') and exists(select 1 from public.feature_flags where key='feedback');
  perform pg_temp.act('a'); set local role authenticated;
  assert public.my_features()='{"keys":[]}'::jsonb, '되돌리면 0043의 답';
  reset role;
  assert (select h from before)=pg_temp.settings_hash();
end $$;
\ir ../migrations/0045_news.sql
do $$ begin
  assert (select h from before)=pg_temp.settings_hash() and (select p from before)=(select md5(string_agg(p::text,'|' order by id)) from public.profiles p);
  assert (select bool_and(news_seen_at=now()) from public.user_settings);
  assert (select level=0 from public.feature_flags where key='news'), '처음에는 비활성';
end $$;
-- 여기부터 회원은 어제까지 읽은 것으로
update public.user_settings set news_seen_at=now()-interval '1 day';

do $$
declare one bigint; two bigint; j jsonb; n int;
begin
  -- 2. 쓰기
  perform pg_temp.act('viewer'); set local role authenticated;
  perform pg_temp.fails('select public.admin_news()', '42501');
  perform pg_temp.act('owner');
  perform pg_temp.fails($q$select public.admin_news_save(null,'zzz','제목','내용',null)$q$, '22023');
  perform pg_temp.fails($q$select public.admin_news_save(null,null,'제목','내용',null)$q$, '22023');
  perform pg_temp.fails($q$select public.admin_news_save(null,'notice','  ','내용',null)$q$, '22023');
  perform pg_temp.fails($q$select public.admin_news_save(null,'notice',null,'내용',null)$q$, '22023');
  perform pg_temp.fails(format('select public.admin_news_save(null,''notice'',%L,''내용'',null)', repeat('가',41)), '22023');
  perform pg_temp.fails(format('select public.admin_news_save(null,''notice'',''제목'',%L,null)', repeat('가',2001)), '22023');
  perform pg_temp.fails($q$select public.admin_news_save(null,'notice','제목','내용','<b>')$q$, '22023');
  perform pg_temp.fails($q$select public.admin_news_save(0,'notice','제목','내용',null)$q$, '22023');
  perform pg_temp.fails('select public.admin_news_publish(0,true)', '22023');
  one := public.admin_news_save(null,'update',' 비밀제목1 ',E'비밀내용1\n','days');
  two := public.admin_news_save(null,'notice','비밀제목2','비밀내용2','');
  assert one<>two and jsonb_array_length(public.admin_news())=2;
  assert (select x->>'title'='비밀제목1' and x->>'body'='비밀내용1' and x->>'help'='days' and x->>'status'='draft' and x->'published_at'='null' from jsonb_array_elements(public.admin_news()) x where (x->>'id')::bigint=one), public.admin_news()::text;
  assert (select x->'help'='null' from jsonb_array_elements(public.admin_news()) x where (x->>'id')::bigint=two);

  -- 3. 공개 단계
  perform pg_temp.act('a');
  perform pg_temp.fails('select public.news_list()', '42501');
  perform pg_temp.fails('select * from public.announcements', '42501');
  perform pg_temp.act('owner'); perform public.admin_news_publish(one,true); perform public.admin_set_flag('news',1);
  perform pg_temp.act('a'); assert public.my_features()='{"keys":[],"news":0}'::jsonb, '꺼져 있으면 0';
  perform pg_temp.act('b'); assert public.my_features()='{"keys":["news"],"news":1}'::jsonb, '테스트 사용자는 먼저 봄';
  perform pg_temp.act('owner'); perform public.admin_set_flag('news',2);

  -- 4. 안 읽은 수. 임시 저장은 보이지 않음
  perform pg_temp.act('a');
  assert public.my_features()->>'news'='1';
  j := public.news_list();
  assert jsonb_array_length(j)=1 and j->0->>'title'='비밀제목1' and (j->0->>'is_new')::boolean and j::text not like '%비밀제목2%' and not (j->0 ? 'status'), j::text;
  -- 목록을 연 뒤 게시된 글은 새 글로 남음
  perform pg_temp.act('owner'); perform public.admin_news_publish(two,true);
  reset role; update public.announcements set published_at=now()-interval '1 hour' where id=one; set local role authenticated;
  perform pg_temp.act('a');
  perform public.news_seen(now()-interval '1 hour');
  j := public.news_list();
  assert public.my_features()->>'news'='1' and j->0->>'title'='비밀제목2' and (j->0->>'is_new')::boolean and not (j->1->>'is_new')::boolean, j::text;
  -- 뒤로 가지 않고, 앞날로도 가지 않음
  perform public.news_seen(now()-interval '30 days'); assert public.my_features()->>'news'='1';
  perform public.news_seen(null); assert public.my_features()->>'news'='1';
  perform public.news_seen('infinity'); assert public.my_features()->>'news'='0';
  reset role;
  assert (select news_seen_at=now() from public.user_settings where user_id=(select id from who where name='a'));
  assert (select news_seen_at<now() from public.user_settings where user_id=(select id from who where name='b')), '남의 것은 그대로';

  -- 5. 고치기는 새 글이 아님, 내렸다 다시 게시하면 새 글
  update public.user_settings set news_seen_at=now()-interval '1 minute' where user_id=(select id from who where name='a');
  update public.announcements set published_at=now()-interval '2 hours';
  set local role authenticated; perform pg_temp.act('owner');
  perform public.admin_news_save(one,'notice','고친제목','고친내용',null); perform public.admin_news_publish(one,true);
  perform pg_temp.act('a');
  assert public.my_features()->>'news'='0' and public.news_list()::text like '%고친제목%';
  perform pg_temp.act('owner'); perform public.admin_news_publish(one,false);
  perform pg_temp.act('a'); assert public.news_list()::text not like '%고친제목%' and public.my_features()->>'news'='0';
  perform pg_temp.act('owner'); perform public.admin_news_publish(one,true);
  perform pg_temp.act('a'); assert public.my_features()->>'news'='1';
  perform pg_temp.act('owner'); j := public.admin_logs();
  assert j::text not like '%비밀%' and j::text not like '%고친%' and j::text like '%news_on%' and j::text like '%news_off%' and j::text like '%news_save%', j::text;
  perform pg_temp.fails(format('select public.admin_news_publish(%s,null)', one), '22023');

  -- 6. 껐을 때
  perform public.admin_set_flag('news',0);
  perform pg_temp.act('a'); assert public.my_features()='{"keys":[],"news":0}'::jsonb;
  perform pg_temp.fails('select public.news_list()', '42501');
  reset role;
  assert not exists(select 1 from public.notifications), '알림을 만들지 않음';
  assert not has_function_privilege('anon','public.news_list()','execute') and not has_function_privilege('anon','public.news_seen(timestamptz)','execute') and not has_function_privilege('anon','public.my_features()','execute');
  -- 뒤에 가입한 회원에게도 예전 소식은 새 글이 아님
  update public.announcements set published_at=now()-interval '1 second';
  insert into auth.users(id,email,aud,role) values ('b0450000-0000-0000-0000-000000000001','late@news.test','authenticated','authenticated');
  assert (select news_seen_at>=now() from public.user_settings where user_id='b0450000-0000-0000-0000-000000000001');
  assert (select h from before)=(select md5(string_agg((to_jsonb(s) - 'news_seen_at')::text, '|' order by user_id)) from public.user_settings s where user_id<>'b0450000-0000-0000-0000-000000000001'), '읽음 표시는 다른 설정을 바꾸지 않음';
end $$;
rollback;
