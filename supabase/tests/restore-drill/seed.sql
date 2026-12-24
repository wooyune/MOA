-- 복구 연습용 가짜 데이터 (restore-drill.sh가 일회용 로컬 DB에만 넣음). 실제 사람·모임이 아님
create function pg_temp.act(p uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, false) $$;
do $$
declare
  a uuid := 'f0000000-0000-4000-8000-000000000001'; b uuid := 'f0000000-0000-4000-8000-000000000002'; c uuid := 'f0000000-0000-4000-8000-000000000003';
  d date := kst_today(); done uuid; talk uuid; code text; cat uuid; slots jsonb; g jsonb; w uuid; p uuid; u uuid;
begin
  insert into auth.users (id, email, aud, role, encrypted_password) select x, 'drill' || n || '@fake.test', 'authenticated', 'authenticated', 'fake-hash-' || n from unnest(array[a, b, c]) with ordinality t(x, n);
  insert into profiles (id, nickname, tag) values (a, '가람', '0001'), (b, '나래', '0002'), (c, '다온', '0003') on conflict (id) do update set nickname = excluded.nickname, tag = excluded.tag;
  foreach u in array array[a, b, c] loop
    insert into user_settings (user_id) values (u) on conflict do nothing;
    update user_settings set routine = '[{"days":[0,1,2,3,4,5,6],"start":1140,"end":1440,"active":true}]', notify = '{"reminder":false}' where user_id = u;
  end loop;
  update user_settings set routine_offline = '[{"days":[0,6],"start":720,"end":1080,"active":true}]' where user_id = a;
  insert into friendships (requester, addressee, status) values (a, b, 'accepted');

  -- 일정: 자정을 넘김 · 시간 없는 기간 · 종일 불가능
  insert into categories (user_id, name, color) values (a, '보드게임', 'green') returning id into cat;
  insert into events (user_id, title, date, start_min, end_min, category_id, memo) values (a, '밤 일정', d + 3, 1380, 1560, cat, '가짜 메모');
  insert into events (user_id, title, date, start_min, end_min, all_day, period_end_min, category_id) values (a, '여행', d + 12, 0, 1440, true, 4320, cat);
  insert into day_offs (user_id, date) values (a, d + 5);
  insert into todos (user_id, title, date) values (a, '가짜 할 일', d);

  -- 확정 모임(내 카테고리 색) · 방에서 고친 응답 · 게스트
  perform pg_temp.act(a);
  done := create_room('확정된 방', '확정된 방', 180, d + 1, d + 20, null, 2, null, null, true, 'online');
  talk := create_room('조율 중인 방', '조율 중인 방', 180, d + 1, d + 20, null, 4, null, null, true, 'online');
  slots := jsonb_build_array(jsonb_build_object('date', d + 6, 'start_min', 1140, 'end_min', 1440));
  select invite_code into code from rooms where id = done;
  perform pg_temp.act(b); perform join_by_code(code); perform submit_room_times(done, slots);
  perform pg_temp.act(a); perform submit_room_times(done, slots); perform confirm_room(done, d + 6, 1140);
  update room_members set category_id = cat where room_id = done and user_id = a;
  perform save_room_days(talk, array[d + 8]::date[], 'off', null, null, '[]');
  perform manage_guests(talk, true);
  select invite_code into code from rooms where id = talk;
  g := guest_access(code, 'join', null, '손님', null);
  perform guest_access(code, 'save', g ->> 'session', null, slots);

  -- 기록: 지난 일정에서 들어온 회차 + 후기, 기록 보내기
  insert into events (user_id, title, date, start_min, end_min, category_id) values (a, '지난 모임', d - 3, 1200, 1470, cat);
  perform records_enable(jsonb_build_array(jsonb_build_object('category_id', cat, 'name', '보드게임')), d - 30);
  perform records_sync(true);
  select id, work_id into p, w from record_plays where user_id = a limit 1;
  update record_works set rating = 4.5 where id = w; update record_plays set review = '가짜 후기' where id = p;
  perform records_send('compare', array[b], null, '지난 모임', 'new', null);
end $$;
