-- 로컬 테스트 전용. 의견 보내기(0044): 하루 한도 · 중복 · 남의 의견 · 운영자 처리 · 답변 알림 · 보관. 끝에 rollback
begin;
create temp table who(name text primary key, id uuid default gen_random_uuid(), aal text default 'aal1');
insert into who(name, aal) values ('a','aal1'),('b','aal1'),('c','aal1'),('owner','aal2'),('viewer','aal2');
grant select on who to anon, authenticated;
insert into auth.users(id,email,aud,role) select id, name||'@fb.test','authenticated','authenticated' from who;
update public.profiles p set nickname='의견'||w.name, tag='0001' from who w where w.id=p.id;
insert into public.app_admins(user_id, role) select id, name from who where name in ('owner','viewer');
create function pg_temp.act(p text) returns void language sql as $$
  select set_config('request.jwt.claims', (select json_build_object('sub', id, 'role','authenticated','aal', aal)::text from who where name=p), true) $$;
create function pg_temp.fails(p text, p_state text) returns void language plpgsql as $$
begin
  execute p;
  raise exception 'allowed: %', p using errcode='P0999';
exception when others then
  if sqlstate <> p_state then raise exception '% → % (%)', p, sqlstate, sqlerrm; end if; end $$;
create function pg_temp.fid(p text) returns bigint language sql security definer as $$ select id from public.feedback where body = p $$;

-- 1. 보내기
do $$
declare i int; r record;
begin
  assert (select level=0 from public.feature_flags where key='feedback'), '처음에는 비활성';
  assert not has_function_privilege('anon','public.send_feedback(text,text,text,boolean,boolean)','execute') and not has_function_privilege('anon','public.my_feedback()','execute');
  perform pg_temp.act('a'); set local role authenticated;
  perform pg_temp.fails($q$select public.send_feedback('bug','home','꺼져 있을 때',false,true)$q$, '42501');
  assert public.my_feedback()='[]'::jsonb;
  reset role;
  update public.feature_flags set level=1 where key='feedback';
  set local role authenticated;
  perform pg_temp.fails($q$select public.send_feedback('bug','home','테스트 단계일 때',false,true)$q$, '42501');
  reset role;
  update public.feature_flags set level=2 where key='feedback';
  set local role authenticated;
  -- 받지 않는 값
  for r in select * from (values ('zzz','home','다섯 글자 이상'),('bug','zzz','다섯 글자 이상'),(null,'home','다섯 글자 이상'),('bug',null,'다섯 글자 이상'),('bug','home',null),('bug','home','네글자야'),('bug','home','  네글자야 '||chr(10)||chr(10)),('bug','home',repeat('가',1001))) v(k,s,b) loop
    perform pg_temp.fails(format('select public.send_feedback(%L,%L,%L,false,true)', r.k, r.s, r.b), '22023');
  end loop;
  assert public.send_feedback('bug','home',' 비밀본문1'||chr(10),true,true)='ok';
  assert public.send_feedback('bug','home','비밀본문1',true,true)='same', '1분 안에 같은 내용';
  assert jsonb_array_length(public.my_feedback())=1 and public.my_feedback()->0->>'body'='비밀본문1';
  for i in 2..4 loop assert public.send_feedback('idea','room','비밀본문'||i,false,false)='ok'; end loop;
  assert public.send_feedback('other','unknown',repeat('가',1000),null,null)='ok', '1000자, 빈 값은 아니요';
  assert public.send_feedback('other','unknown',repeat('가',1000),false,false)='same', '한도가 차도 방금 보낸 것은 보낸 것으로';
  assert public.send_feedback('pain','home','여섯 번째 의견',false,true)='limit';
  assert jsonb_array_length(public.my_feedback())=5;
  -- 다른 사람은 상관없음. 남의 의견은 안 보임
  perform pg_temp.act('b');
  assert public.send_feedback('pain','avail','비밀본문1',false,true)='ok';
  assert jsonb_array_length(public.my_feedback())=1 and public.my_feedback()->0->>'screen'='avail';
  assert not (public.my_feedback()->0 ?| array['user_id','dup_of']), public.my_feedback()::text;
  perform pg_temp.fails('select * from public.feedback', '42501');
  reset role;
  -- 한국 날짜로 어제면 다시 셈. 1분이 지났으면 같은 내용도 됨
  update public.feedback set created_at = (public.kst_today()::timestamp at time zone 'Asia/Seoul') - interval '1 second' where user_id=(select id from who where name='a');
  perform pg_temp.act('a'); set local role authenticated;
  assert public.send_feedback('pain','home','비밀본문2',false,true)='ok';
  reset role;
  delete from public.feedback where user_id=(select id from who where name='a') and kind='pain';
  update public.feature_flags set level=0 where key='feedback';
  set local role authenticated;
  assert jsonb_array_length(public.my_feedback())=5, '꺼도 보낸 목록은 보임';
  reset role;
end $$;

-- 2. 운영자 처리
do $$
declare j jsonb; one bigint; two bigint; three bigint; other bigint; n int;
begin
  update public.feedback set body='원본 의견이에요' where user_id=(select id from who where name='b');
  one := pg_temp.fid('원본 의견이에요'); two := pg_temp.fid('비밀본문2'); three := pg_temp.fid('비밀본문3'); other := pg_temp.fid('비밀본문1');
  perform pg_temp.act('viewer'); set local role authenticated;
  perform pg_temp.fails('select public.admin_feedback()', '42501');
  perform pg_temp.act('owner');
  j := public.admin_feedback();
  assert jsonb_array_length(j->'items')=6 and (j->'counts'->>'new')::int=6 and (j->'counts'->>'done')::int=0, j::text;
  assert j::text not like '%user_id%' and j::text not like '%의견a%' and j::text not like '%의견b%' and j::text not like '%'||(select id from who where name='a')||'%', '보낸 사람은 나오지 않음';
  assert (j->'items'->0->>'id')::bigint > (j->'items'->1->>'id')::bigint, '최근 것부터';
  assert jsonb_array_length(public.admin_feedback(null, (j->'items'->3->>'id')::bigint)->'items')=2, '다음 쪽';
  perform pg_temp.fails($q$select public.admin_feedback('zzz')$q$, '22023');

  -- 묶기: 원본 상태를 따라감
  perform public.admin_feedback_set(one,'reviewing',null);
  perform public.admin_feedback_set(two,'new',one);
  assert jsonb_array_length(public.admin_feedback('reviewing')->'items')=2;
  perform public.admin_feedback_set(one,'done',null);
  assert (public.admin_feedback('done')->'counts'->>'done')::int=2 and jsonb_array_length(public.admin_feedback('done')->'items')=2;
  -- 한 단계만
  perform pg_temp.fails(format('select public.admin_feedback_set(%s,''new'',%s)', one, one), '22023');
  perform pg_temp.fails(format('select public.admin_feedback_set(%s,''new'',%s)', three, two), '22023');
  perform pg_temp.fails(format('select public.admin_feedback_set(%s,''new'',%s)', one, three), '22023');
  perform pg_temp.fails(format('select public.admin_feedback_set(%s,''new'',0)', three), '22023');
  perform pg_temp.fails('select public.admin_feedback_set(0,''new'',null)', '22023');
  perform pg_temp.fails(format('select public.admin_feedback_set(%s,''zzz'',null)', one), '22023');
  perform pg_temp.fails(format('select public.admin_feedback_set(%s,null,null)', one), '22023');
  -- 풀면 따로 움직임
  perform public.admin_feedback_set(two,'planned',null);
  perform public.admin_feedback_set(one,'reviewing',null);
  assert jsonb_array_length(public.admin_feedback('planned')->'items')=1;
  reset role;
  assert (select done_at is null from public.feedback where id=one) and (select done_at is null from public.feedback where id=two), '다시 열면 완료한 때도 지움';
  set local role authenticated;
  n := jsonb_array_length(public.admin_logs());
  perform public.admin_feedback_set(one,'reviewing',null);
  assert jsonb_array_length(public.admin_logs())=n, '바뀐 게 없으면 남기지 않음';

  -- 답변
  perform pg_temp.fails(format('select public.admin_feedback_reply(%s,''답변이에요'')', three), '22023'); -- 답변을 원하지 않음
  perform pg_temp.fails(format('select public.admin_feedback_reply(%s,''  '')', other), '22023');
  perform pg_temp.fails(format('select public.admin_feedback_reply(%s,%L)', other, repeat('가',1001)), '22023');
  perform pg_temp.fails('select public.admin_feedback_reply(0,''답변이에요'')', '22023');
  perform public.admin_feedback_reply(other,' 비밀답변1 ');
  perform public.admin_feedback_reply(other,'비밀답변2');
  j := public.admin_logs();
  assert j::text not like '%비밀%' and j::text like '%feedback_reply%' and j::text like '%feedback_status%' and j::text like '%feedback_dup%', j::text;
  reset role;
  assert (select count(*)=1 from public.notifications where type='feedback_reply'), '첫 답변만 알림';
  assert (select user_id=(select id from who where name='a') and room_id is null and actor_id is null and data='{}'::jsonb and read_at is null from public.notifications where type='feedback_reply'), '본문은 넣지 않음';
  perform pg_temp.act('a'); set local role authenticated;
  assert (select x->>'reply' from jsonb_array_elements(public.my_feedback()) x where x->>'body'='비밀본문1')='비밀답변2';
  perform pg_temp.act('b'); assert public.my_feedback()::text not like '%비밀%';
  reset role;
end $$;

-- 3. 보관: 완료 1년 뒤에만 지움. 탈퇴하면 바로
do $$
declare a uuid := (select id from who where name='a'); b uuid := (select id from who where name='b');
begin
  update public.feedback set created_at=now()-interval '3 years';
  update public.feedback set status='done', done_at=now()-interval '366 days' where body='비밀본문3';
  update public.feedback set status='done', done_at=now()-interval '364 days' where body='비밀본문4';
  perform public.ops_nightly();
  assert pg_temp.fid('비밀본문3') is null and pg_temp.fid('비밀본문4') is not null and pg_temp.fid('비밀본문1') is not null;
  -- 원본을 보낸 사람이 탈퇴하면 묶인 것은 남고 풀림
  update public.feedback set dup_of=pg_temp.fid('원본 의견이에요') where body='비밀본문2';
  delete from auth.users where id=b;
  assert not exists(select 1 from public.feedback where user_id=b) and (select dup_of is null from public.feedback where body='비밀본문2');
  insert into public.admin_log(at, action) values (now()-interval '366 days','old');
  perform public.ops_nightly();
  assert not exists(select 1 from public.admin_log where action='old'), '작업 기록 정리도 그대로';
end $$;

-- 4. 되돌리기: 0043 상태로
\ir ../rollback/0046.sql
\ir ../rollback/0045.sql
\ir ../rollback/0044.sql
do $$
begin
  assert to_regclass('public.feedback') is null and to_regprocedure('public.my_feedback()') is null and to_regprocedure('public.admin_feedback(text,bigint)') is null;
  assert not exists(select 1 from public.feature_flags where key='feedback');
  insert into public.admin_log(at, action) values (now()-interval '366 days','old');
  perform public.ops_nightly();
  assert not exists(select 1 from public.admin_log where action='old');
  assert not has_function_privilege('authenticated','public.ops_nightly()','execute');
end $$;
rollback;
