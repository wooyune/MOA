-- T11: 같은 방의 두 멤버 중 내 카테고리만 지정. 1분 이내에도 즉시 한 번만 수집.
-- 로컬 테스트 DB에서 실행. 날짜는 한국 시간 기준 어제.
begin;
do $$
declare
  me uuid := gen_random_uuid();
  other_member uuid := gen_random_uuid();
  room uuid := gen_random_uuid();
  cat uuid := gen_random_uuid();
  d date := (now() at time zone 'Asia/Seoul')::date - 1;
begin
  insert into auth.users(id, email, aud, role)
    select id, id::text || '@records.test', 'authenticated', 'authenticated'
    from unnest(array[me, other_member]) as t(id);
  insert into rooms(id, name, game, playtime_min, range_start, range_end, host_id, confirmed_date, confirmed_start)
    values (room, '지난 모임', '안개 속 저택', 180, d, d, me, d, 600);
  insert into room_members(room_id, user_id) values (room, me), (room, other_member);

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  insert into categories(id, name, color) values (cat, '머미', 'purple');
  perform records_enable(jsonb_build_array(jsonb_build_object('category_id', cat, 'name', '머미')), null);
  if exists (select from record_plays) then raise exception '연결 전 수집됨'; end if;

  perform set_meeting_category(room, cat);
  if (records_sync(false)->>'skipped')::boolean is not true then raise exception '수집 간격 확인 실패'; end if;
  perform records_sync(true);
  perform records_sync(true);
  if (select count(*) from record_plays) <> 1 or not exists (
    select from record_plays p join record_works w on w.id = p.work_id
    where p.source_key = 'm:' || room and p.source_room_id = room and p.src_category = cat
      and p.date = d and p.start_min = 600 and p.end_min = 780 and w.title = '안개 속 저택'
  ) then raise exception '확정 모임 기록 불일치'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', other_member, 'role', 'authenticated')::text, true);
  if exists (select from record_plays) or exists (select from record_works)
    or exists (select from room_members where room_id = room and user_id = other_member and category_id is not null)
    then raise exception '다른 멤버의 기록 또는 카테고리 영향'; end if;
end $$;
rollback;
