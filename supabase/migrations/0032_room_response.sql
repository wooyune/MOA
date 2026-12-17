-- 기존 모임과 응답은 그대로 둔다. 0015의 방장 자동 제출 조건만 변경.
create or replace function public.create_room(p_name text, p_game text, p_playtime int, p_start date, p_end date, p_min int, p_capacity int,
  p_pref_start int default 1140, p_pref_end int default 1440) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  rid uuid;
  today date := kst_today();
  max_end date := (date_trunc('month', today) + interval '13 months' - interval '1 day')::date;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_start < today then raise exception '지난 날은 고를 수 없어요'; end if;
  if p_end > max_end then raise exception '날짜 범위가 너무 길어요'; end if;
  if p_capacity is null or p_capacity < 2 or p_capacity > 20 then raise exception '총원은 2~20명이에요'; end if;
  if p_min is not null and (p_min < 2 or p_min >= p_capacity) then raise exception '최소 인원은 총원보다 적어야 해요'; end if;
  insert into rooms (name, game, playtime_min, range_start, range_end, min_members, host_id, capacity, pref_start, pref_end)
  values (p_name, p_game, p_playtime, p_start, p_end, p_min, auth.uid(), p_capacity, p_pref_start, p_pref_end)
  returning id into rid;
  insert into room_members (room_id, user_id, seen_at) values (rid, auth.uid(), now());
  -- 루틴이 없는 방장도 참여자처럼 방에서 직접 제출한다.
  if exists (select 1 from user_settings where user_id = auth.uid()
             and jsonb_typeof(routine) = 'array' and routine <> '[]'::jsonb) then
    perform _prefill_member(rid, auth.uid());
  end if;
  return rid;
end $$;
revoke execute on function public.create_room(text,text,int,date,date,int,int,int,int) from public, anon;
grant execute on function public.create_room(text,text,int,date,date,int,int,int,int) to authenticated;

-- 루틴 없이 직접 고른 시간. 본인 행을 잠그고 기존 RLS와 register_room의
-- 제출·알림 처리를 이용한다. 빈 배열은 종일 가능으로 대체되지 않도록 거절한다.
create or replace function public.submit_room_times(p_room uuid, p_slots jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  submitted timestamptz;
  r public.rooms;
  slot record;
begin
  select submitted_at into submitted from public.room_members
    where room_id = p_room and user_id = me for update;
  if not found then raise exception 'not a member'; end if;
  if submitted is not null then return; end if;

  select * into r from public.rooms where id = p_room;
  if not found or r.confirmed_date is not null or r.ended_at is not null then
    raise exception '이미 확정되거나 종료된 모임이에요';
  end if;
  if jsonb_typeof(p_slots) is distinct from 'array' or jsonb_array_length(p_slots) not between 1 and 800 then
    raise exception '가능 시간을 선택해 주세요';
  end if;

  delete from public.availability where room_id = p_room and user_id = me;
  for slot in select * from jsonb_to_recordset(p_slots) as t(date date, start_min int, end_min int) loop
    if slot.date not between r.range_start and r.range_end + 1
       or slot.start_min < 0 or slot.end_min > 1440 or slot.start_min >= slot.end_min
       or slot.start_min % 30 <> 0 or slot.end_min % 30 <> 0 then
      raise exception '가능 시간 범위를 확인해 주세요';
    end if;
    insert into public.availability(room_id, user_id, date, start_min, end_min)
      values(p_room, me, slot.date, slot.start_min, slot.end_min);
  end loop;
  perform public.register_room(p_room);
end $$;
revoke execute on function public.submit_room_times(uuid,jsonb) from public, anon;
grant execute on function public.submit_room_times(uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';
