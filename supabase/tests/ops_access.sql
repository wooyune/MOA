-- 로컬 테스트 전용. 운영자 함수와 표가 운영자 말고는 모두에게 막히는지. 끝에 rollback.
-- 함수는 이름(admin_%)으로 DB에서 찾으니, 새 운영자 함수를 만들면 저절로 함께 확인됨. 새 표는 아래 목록에 더함
begin;
create temp table who(name text primary key, id uuid default gen_random_uuid(), aal text default 'aal1');
insert into who(name, aal) values ('member','aal2'),('host','aal1'),('owner1','aal1'),('viewer','aal2'),('owner','aal2'),('tester','aal1');
grant select on who to anon, authenticated;
insert into auth.users(id,email,aud,role) select id, name||'@ops.test','authenticated','authenticated' from who;
update public.profiles p set nickname='운영'||w.name, tag='0001' from who w where w.id=p.id;
insert into public.app_admins(user_id, role) select id, case name when 'viewer' then 'viewer' else 'owner' end from who where name in ('owner1','viewer','owner');
insert into public.feature_flags(key) values ('demo');
create function pg_temp.act(p text) returns void language sql as $$
  select set_config('request.jwt.claims', coalesce((select json_build_object('sub', id, 'role','authenticated','aal', aal)::text from who where name=p), '{"role":"anon"}'), true) $$;
create function pg_temp.denied(p text) returns void language plpgsql as $$
begin
  execute p;
  raise exception 'allowed: %', p using errcode='P0999';
exception when insufficient_privilege then null; end $$;

do $$
declare
  f record; w text; t text; op text; args text;
  tables text[] := array['app_admins','admin_log','feature_flags','feature_testers','feedback','announcements','stat_days','stat_rooms','stat_members','stat_guests','stat_daily'];
  -- 통계만 보는 운영자도 되는 함수
  viewer_ok text[] := array['admin_stats'];
begin
  -- 방장도 운영자가 아님
  insert into public.rooms(name,game,playtime_min,range_start,range_end,host_id,invite_code)
    select '방','방',60,current_date,current_date+7,id,'opstest001' from who where name='host';

  -- 1. 함수
  for f in select p.oid::regprocedure::text sig, p.proname, p.proargtypes from pg_proc p
    where p.pronamespace='public'::regnamespace and p.proname like 'admin\_%' and p.proname <> 'admin_state' loop
    assert not has_function_privilege('anon', f.sig, 'execute'), 'anon '||f.sig;
    assert has_function_privilege('authenticated', f.sig, 'execute'), 'grant '||f.sig;
    select coalesce(string_agg('null::'||format_type(x,null), ','), '') into args from unnest(f.proargtypes) x;
    foreach w in array array['member','host','owner1','tester','viewer'] loop
      if w='viewer' and f.proname = any(viewer_ok) then continue; end if;
      perform pg_temp.act(w);
      set local role authenticated;
      perform pg_temp.denied(format('select public.%I(%s)', f.proname, args));
      reset role;
    end loop;
  end loop;
  -- 안에서만 쓰는 함수는 아무도 직접 못 부름
  foreach t in array array['_ops_role()','_admin(boolean)','_log(text,text)','_feature(text,uuid)','_outsider(uuid)','ops_nightly()','_trim(text)','_stats_on(uuid)','_stats_seen(uuid)','_stats_rooms()','_stats_members()','_stats_guests()','_stats_covered(date,date)','_stats_roll(date)'] loop
    foreach w in array array['anon','authenticated','service_role'] loop
      assert not has_function_privilege(w, 'public.'||t, 'execute'), w||' '||t;
    end loop;
  end loop;
  assert not has_function_privilege('anon','public.admin_state()','execute');
  assert not has_function_privilege('anon','public.my_features()','execute');

  -- 2. 표: 운영자도 직접은 못 읽음
  foreach t in array tables loop
    assert (select relrowsecurity from pg_class where oid=('public.'||t)::regclass), 'rls '||t;
    foreach w in array array['anon','authenticated','service_role'] loop
      foreach op in array array['select','insert','update','delete'] loop
        assert not has_table_privilege(w, 'public.'||t, op), w||' '||op||' '||t;
      end loop;
    end loop;
  end loop;
end $$;

-- 3. 자기 상태
do $$
declare r record;
begin
  for r in select * from (values ('member','none'),('host','none'),('tester','none'),('owner1','mfa'),('viewer','viewer'),('owner','owner')) v(w, want) loop
    perform pg_temp.act(r.w); set local role authenticated;
    assert public.admin_state() = r.want, r.w||' '||public.admin_state();
    reset role;
  end loop;
  -- 회원이 고칠 수 있는 칸으로는 운영자가 될 수 없음
  perform pg_temp.act('member'); set local role authenticated;
  update public.user_settings set notify='{"role":"owner","admin":true}' where user_id=auth.uid();
  update public.profiles set nickname='운영자' where id=auth.uid();
  assert public.admin_state()='none';
  reset role;
end $$;

-- 4. 기능 공개
do $$
declare first timestamptz; prev timestamptz; n int; j jsonb;
begin
  perform pg_temp.act('owner'); set local role authenticated;
  assert public.admin_tester('  운영TESTER ', true)='ok', '띄어쓰기·대소문자';
  assert public.admin_tester('운영tester', true)='ok', '두 번 넣어도 하나';
  assert public.admin_tester('없는사람', true)='not_found';
  perform pg_temp.act('tester'); assert public.my_features()->'keys'='[]'::jsonb;
  perform pg_temp.act('owner'); perform public.admin_set_flag('demo',1);
  perform pg_temp.act('tester'); assert public.my_features()->'keys'='["demo"]'::jsonb;
  perform pg_temp.act('member'); assert public.my_features()->'keys'='[]'::jsonb;
  reset role;
  assert (select first_on_at is null from public.feature_flags where key='demo'), '테스트 공개는 처음 켠 날이 아님';
  assert not public._outsider((select id from who where name='tester')) and not public._outsider((select id from who where name='viewer')) and public._outsider((select id from who where name='member'));
  update public.feature_flags set changed_at='2020-01-01' where key='demo';
  set local role authenticated;
  perform pg_temp.act('owner'); perform public.admin_set_flag('demo',2);
  perform pg_temp.act('member'); assert public.my_features()->'keys'='["demo"]'::jsonb;
  reset role;
  select first_on_at, changed_at into first, prev from public.feature_flags where key='demo';
  assert first is not null and prev > '2020-01-02';
  update public.feature_flags set first_on_at='2020-01-01', changed_at='2020-01-01' where key='demo';
  set local role authenticated; perform pg_temp.act('owner');
  perform public.admin_set_flag('demo',2); -- 같은 값: 아무것도 안 바뀜
  reset role;
  assert (select changed_at='2020-01-01' from public.feature_flags where key='demo');
  set local role authenticated; perform pg_temp.act('owner');
  perform public.admin_set_flag('demo',0); perform public.admin_set_flag('demo',2);
  begin perform public.admin_set_flag('demo',3); raise exception 'level 3'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_set_flag('demo',null); raise exception 'level null'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_set_flag('zzz',1); raise exception 'unknown key'; exception when invalid_parameter_value then null; end;
  j := public.admin_flags();
  assert j->'testers'='["운영tester"]'::jsonb and j->'flags'->0->>'key'='demo' and (j->'flags'->0->>'level')='2', j::text;
  assert public.admin_tester('운영tester', false)='ok';
  assert public.admin_flags()->'testers'='[]'::jsonb;
  j := public.admin_logs();
  -- 테스트 사용자 넣기 1 + 단계 1·2·0·2 + 빼기 1. 두 번 넣기·같은 값·거절된 것은 남지 않음
  assert jsonb_array_length(j)=6, j::text;
  assert j->0->>'action'='tester_off' and j->0->>'admin'='운영owner' and j::text not like '%운영tester%', '닉네임은 남기지 않음';
  assert jsonb_array_length(public.admin_logs((j->1->>'id')::bigint))=4, '다음 쪽';
  reset role;
  assert (select first_on_at='2020-01-01' and changed_at > '2020-01-02' from public.feature_flags where key='demo'), '처음 켠 날은 그대로';
end $$;

-- 5. 1년 지난 작업 기록만 지움, 운영자가 탈퇴해도 기록은 이름 없이 남음
do $$
declare n int;
begin
  insert into public.admin_log(at, action) values (now()-interval '366 days','old'),(now()-interval '364 days','keep');
  perform public.ops_nightly();
  assert not exists(select 1 from public.admin_log where action='old') and exists(select 1 from public.admin_log where action='keep');
  assert (select count(*)=1 from cron.job where jobname='moa-ops-nightly' and schedule='20 15 * * *');
  select count(*) into n from public.admin_log;
  delete from auth.users where id=(select id from who where name='owner');
  assert (select count(*)=n from public.admin_log) and not exists(select 1 from public.admin_log a join who w on w.id=a.admin where w.name='owner');
  assert not exists(select 1 from public.app_admins a join who w on w.id=a.user_id where w.name='owner');
end $$;

-- 6. 되돌리기: 기존 표는 그대로
create temp table before as select md5(string_agg(x,'|' order by x)) h from (select p::text x from public.profiles p union all select (to_jsonb(s) - 'news_seen_at')::text from public.user_settings s union all select r::text from public.rooms r) q;
\ir ../rollback/0047.sql
\ir ../rollback/0046.sql
\ir ../rollback/0045.sql
\ir ../rollback/0044.sql
\ir ../rollback/0043.sql
do $$
begin
  assert to_regclass('public.app_admins') is null and to_regclass('public.feature_flags') is null and to_regprocedure('public.admin_state()') is null;
  assert not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and (proname like 'admin\_%' or proname in ('_ops_role','_admin','_log','_feature','_outsider','ops_nightly','my_features')));
  assert not exists(select 1 from cron.job where jobname='moa-ops-nightly');
  assert (select h from before) = (select md5(string_agg(x,'|' order by x)) from (select p::text x from public.profiles p union all select (to_jsonb(s) - 'news_seen_at')::text from public.user_settings s union all select r::text from public.rooms r) q);
end $$;
rollback;
