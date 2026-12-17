-- 0024c 점검: 일정 날짜 옮기기 · 원본 삭제 뒤 기록 남기기/지우기. 로컬 전용, 늘 rollback
begin;
do $$
declare
  me uuid := gen_random_uuid();
  cat uuid := gen_random_uuid();
  one uuid := gen_random_uuid();   -- 한 번짜리 일정
  wk uuid := gen_random_uuid();    -- 매주 반복
  gone1 uuid := gen_random_uuid(); -- 후기 쓴 뒤 지울 일정
  gone2 uuid := gen_random_uuid(); -- 입력 없이 지울 일정(남기기 고름)
  gone3 uuid := gen_random_uuid(); -- 지우기 고름
  d0 date := current_date - 20;
  wd date;
  p record_plays;
  n int;
  ids uuid[];
begin
  insert into auth.users(id, email, aud, role) values (me, me || '@records.test', 'authenticated', 'authenticated');
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  insert into categories(id, name, color) values (cat, 'TRPG', 'purple');
  -- 반복은 d0의 요일로 3주
  wd := d0;
  insert into events(id, user_id, title, date, start_min, end_min, category_id) values
    (one, me, '안개 저택', d0 + 1, 600, 700, cat),
    (gone1, me, '후기 쓸 일정', d0 + 2, 600, 700, cat),
    (gone2, me, '남길 일정', d0 + 3, 600, 700, cat),
    (gone3, me, '지울 일정', d0 + 4, 600, 700, cat);
  insert into events(id, user_id, title, date, start_min, end_min, repeat_days, repeat_until, category_id)
    values (wk, me, '금요 캠페인', wd, 1200, 1300, array[extract(dow from wd)::int], wd + 14, cat);
  perform records_enable(jsonb_build_array(jsonb_build_object('category_id', cat, 'name', 'TRPG')), null);
  perform records_sync(true);
  if (select count(*) from record_plays) <> 7 then raise exception 'setup: %', (select count(*) from record_plays); end if;

  -- ① 한 번짜리 일정: 후기 쓰고 날짜를 하루 뒤로
  update record_plays set review = '재밌었다' where source_key = 'e:' || one || ':' || (d0 + 1);
  update events set date = d0 + 5 where id = one;
  perform records_move_occurrence(one, d0 + 1, d0 + 5);
  perform records_sync(true);
  if (select count(*) from record_plays where source_key like 'e:' || one || ':%') <> 1 then raise exception 'move: duplicated'; end if;
  select * into p from record_plays where source_key like 'e:' || one || ':%';
  if p.date <> d0 + 5 or p.review is distinct from '재밌었다' or p.source_gone then raise exception 'move: %', row_to_json(p); end if;

  -- ① 반복의 "이 날만" 날짜 옮기기 (둘째 주 → 하루 뒤)
  update record_plays set review = '2회차' where source_key = 'e:' || wk || ':' || (wd + 7);
  update events set exceptions = array[wd + 7] where id = wk;
  insert into events(user_id, title, date, start_min, end_min, category_id, series_id)
    values (me, '금요 캠페인', wd + 8, 1200, 1300, cat, wk);
  perform records_move_occurrence(wk, wd + 7, wd + 8);
  perform records_sync(true);
  if (select count(*) from record_plays where source_key like 'e:' || wk || ':%') <> 3 then raise exception 'move this: count'; end if;
  if not exists (select 1 from record_plays where source_key = 'e:' || wk || ':' || (wd + 8) and review = '2회차' and not source_gone)
    then raise exception 'move this: review'; end if;

  -- 이미 새 날짜로 먼저 수집됐어도(입력 없는 자동) 옮긴 줄 하나만 남음
  update record_plays set review = '3회차' where source_key = 'e:' || wk || ':' || (wd + 14);
  update events set exceptions = array[wd + 7, wd + 14] where id = wk;
  insert into events(user_id, title, date, start_min, end_min, category_id, series_id)
    values (me, '금요 캠페인', wd + 13, 1200, 1300, cat, wk);
  perform records_sync(true); -- 옮기기 전에 수집이 먼저 돈 경우
  perform records_move_occurrence(wk, wd + 14, wd + 13);
  perform records_sync(true);
  if (select count(*) from record_plays where source_key like 'e:' || wk || ':%') <> 3 then raise exception 'move race: count'; end if;
  if not exists (select 1 from record_plays where source_key = 'e:' || wk || ':' || (wd + 13) and review = '3회차')
    then raise exception 'move race: review'; end if;

  -- ② 후기 쓴 기록: 원본이 지워진 뒤 [기록 남기기] → 다음 수집에서 다시 묻지 않음
  update record_plays set review = '남겨 줘' where source_key like 'e:' || gone1 || ':%';
  delete from events where id = gone1;
  perform records_sync(true);
  select array_agg(id) into ids from record_plays where source_gone;
  if coalesce(array_length(ids, 1), 0) <> 1 then raise exception 'gone: %', ids; end if;
  perform records_resolve_source(ids, true);
  perform records_sync(true);
  perform records_sync(true);
  select * into p from record_plays where id = ids[1];
  if p.source_gone or p.source_type <> 'manual' or p.source_key is not null or p.review <> '남겨 줘' then raise exception 'keep: %', row_to_json(p); end if;

  -- ② 입력 없는 자동 기록: 일정을 지우기 전에 남기기를 고르면 남음
  select array_agg(id) into ids from record_plays where source_key like 'e:' || gone2 || ':%';
  perform records_resolve_source(ids, true);
  delete from events where id = gone2;
  perform records_sync(true);
  if not exists (select 1 from record_plays where id = ids[1] and source_type = 'manual' and status = 'confirmed')
    then raise exception 'keep untouched'; end if;

  -- 지우기를 고르면 회차·빈 작품이 지워지고 다시 수집되지 않음
  select array_agg(id) into ids from record_plays where source_key like 'e:' || gone3 || ':%';
  perform records_resolve_source(ids, false);
  perform records_sync(true);
  if exists (select 1 from record_plays where source_key like 'e:' || gone3 || ':%') then raise exception 'drop: recollected'; end if;
  if exists (select 1 from record_works where title = '지울 일정') then raise exception 'drop: work left'; end if;

  get diagnostics n = row_count;
  raise notice 'records_0024c ok';
end $$;
rollback;
