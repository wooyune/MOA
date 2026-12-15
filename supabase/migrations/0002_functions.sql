-- MOA 서버 함수: 여러 사람에게 영향을 주는 동작은 모두 여기서 처리하고 알림도 함께 넣습니다.

-- ───────────────────────── 닉네임#태그 ─────────────────────────
create or replace function public.free_tags(p_nick text, p_count int default 3) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare
  result text[] := '{}';
  t text;
  tries int := 0;
begin
  while coalesce(array_length(result, 1), 0) < p_count and tries < 200 loop
    t := lpad((floor(random() * 10000))::int::text, 4, '0');
    tries := tries + 1;
    if not (t = any(result)) and not exists (select 1 from profiles where nickname = p_nick and tag = t and id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)) then
      result := result || t;
    end if;
  end loop;
  return result;
end $$;

create or replace function public.check_tag(p_nick text, p_tag text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'available', not exists (select 1 from profiles where nickname = p_nick and tag = p_tag and id <> auth.uid()),
    'suggestions', free_tags(p_nick, 3)
  );
$$;

-- 성공하면 'ok', 조합이 이미 있으면 'taken'
create or replace function public.set_profile(p_nick text, p_tag text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from profiles where nickname = p_nick and tag = p_tag and id <> auth.uid()) then
    return 'taken';
  end if;
  update profiles set nickname = p_nick, tag = p_tag where id = auth.uid();
  return 'ok';
exception when unique_violation then
  return 'taken';
end $$;

-- ───────────────────────── 모임방 만들기·초대 ─────────────────────────
create or replace function public.create_room(p_name text, p_game text, p_playtime int, p_start date, p_end date, p_min int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  rid uuid;
  today date := kst_today();
  max_end date := (date_trunc('month', today) + interval '13 months' - interval '1 day')::date;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_start < today then raise exception '지난 날은 고를 수 없어요'; end if;
  if p_end > max_end then raise exception '날짜 범위가 너무 길어요'; end if;
  insert into rooms (name, game, playtime_min, range_start, range_end, min_members, host_id)
  values (p_name, p_game, p_playtime, p_start, p_end, p_min, auth.uid())
  returning id into rid;
  insert into room_members (room_id, user_id) values (rid, auth.uid());
  return rid;
end $$;

-- 친구를 바로 방에 넣기. 넣은 사람 수를 돌려줌
create or replace function public.invite_friends(p_room uuid, p_users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  n int := 0;
begin
  if not is_member(p_room) then raise exception 'not a member'; end if;
  foreach u in array p_users loop
    if is_friend(u)
       and not exists (select 1 from blocks where blocker = u and blocked = auth.uid())
       and not exists (select 1 from room_bans where room_id = p_room and user_id = u)
       and not exists (select 1 from room_members where room_id = p_room and user_id = u) then
      insert into room_members (room_id, user_id) values (p_room, u);
      perform notify(u, 'room_invite', p_room, auth.uid());
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- 초대 링크 미리보기 (로그인 전에도 씀)
create or replace function public.invite_preview(p_code text) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  r rooms;
  member boolean;
begin
  select * into r from rooms where invite_code = p_code;
  if r.id is null then
    if exists (select 1 from deleted_rooms where invite_code = p_code) then
      return json_build_object('status', 'deleted');
    end if;
    return json_build_object('status', 'invalid');
  end if;
  member := auth.uid() is not null and exists (select 1 from room_members where room_id = r.id and user_id = auth.uid());
  if r.ended_at is not null then
    return json_build_object('status', case when member then 'past' else 'ended' end, 'room_id', r.id);
  end if;
  return json_build_object(
    'status', 'ok',
    'room_id', r.id,
    'name', r.name,
    'game', r.game,
    'inviter', display_name(r.host_id),
    'member_count', (select count(*) from room_members where room_id = r.id),
    'is_member', member
  );
end $$;
grant execute on function public.invite_preview(text) to anon;

create or replace function public.join_by_code(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare
  r rooms;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into r from rooms where invite_code = p_code;
  if r.id is null then
    return json_build_object('status', case when exists (select 1 from deleted_rooms where invite_code = p_code) then 'deleted' else 'invalid' end);
  end if;
  if exists (select 1 from room_members where room_id = r.id and user_id = auth.uid()) then
    return json_build_object('status', case when r.ended_at is not null then 'past' else 'member' end, 'room_id', r.id);
  end if;
  if r.ended_at is not null then return json_build_object('status', 'ended'); end if;
  if exists (select 1 from room_bans where room_id = r.id and user_id = auth.uid()) then
    return json_build_object('status', 'banned');
  end if;
  insert into room_members (room_id, user_id, via_link, join_prompt) values (r.id, auth.uid(), true, true);
  return json_build_object('status', 'joined', 'room_id', r.id);
end $$;

-- ───────────────────────── 나가기·방장 기능 ─────────────────────────
create or replace function public._remove_member(p_room uuid, p_user uuid, p_kicked boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  next_host uuid;
begin
  select * into r from rooms where id = p_room for update;
  if r.id is null then return; end if;
  delete from room_members where room_id = p_room and user_id = p_user;
  delete from availability where room_id = p_room and user_id = p_user;
  delete from change_requests where room_id = p_room and user_id = p_user;
  delete from events where scope_room_id = p_room and user_id = p_user;
  delete from events where meeting_room_id = p_room and user_id = p_user and kind = 'meeting' and r.ended_at is null;
  if not exists (select 1 from room_members where room_id = p_room) then
    insert into deleted_rooms (invite_code) values (r.invite_code) on conflict do nothing;
    delete from rooms where id = p_room;
    return;
  end if;
  if r.host_id = p_user then
    select user_id into next_host from room_members where room_id = p_room order by joined_at, user_id limit 1;
    update rooms set host_id = next_host where id = p_room;
    perform notify(next_host, 'became_host', p_room, null);
  elsif not p_kicked then
    perform notify(r.host_id, 'member_left', p_room, p_user);
  end if;
end $$;
revoke execute on function public._remove_member(uuid, uuid, boolean) from public, anon, authenticated;

create or replace function public.leave_room(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_room) then raise exception 'not a member'; end if;
  if exists (select 1 from rooms where id = p_room and ended_at is not null) then raise exception '끝난 모임은 나갈 수 없어요'; end if;
  perform _remove_member(p_room, auth.uid(), false);
end $$;

create or replace function public.kick_member(p_room uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from rooms where id = p_room and host_id = auth.uid()) then raise exception 'host only'; end if;
  if p_user = auth.uid() then raise exception 'cannot kick self'; end if;
  insert into room_bans (room_id, user_id) values (p_room, p_user) on conflict do nothing;
  perform _remove_member(p_room, p_user, true);
end $$;

create or replace function public.transfer_host(p_room uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from rooms where id = p_room and host_id = auth.uid()) then raise exception 'host only'; end if;
  if not exists (select 1 from room_members where room_id = p_room and user_id = p_user) then raise exception 'not a member'; end if;
  update rooms set host_id = p_user where id = p_room;
  perform notify(p_user, 'became_host', p_room, auth.uid());
end $$;

create or replace function public.delete_room(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  code text;
begin
  select invite_code into code from rooms where id = p_room and host_id = auth.uid() and ended_at is null;
  if code is null then raise exception 'host only'; end if;
  insert into deleted_rooms (invite_code) values (code) on conflict do nothing;
  delete from rooms where id = p_room;
end $$;

create or replace function public.keep_room(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update rooms set kept = true where id = p_room and host_id = auth.uid();
  update notifications set result = '유지했어요 · 다시 묻지 않아요', read_at = coalesce(read_at, now())
  where user_id = auth.uid() and room_id = p_room and type = 'deadline_host' and result is null;
end $$;

-- ───────────────────────── 기입·확정 ─────────────────────────
-- 기입 완료. 이번에 모두 기입했으면 true
create or replace function public.submit_availability(p_room uuid, p_candidates int default 0) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  first_time boolean;
  r rooms;
  m record;
begin
  if not is_member(p_room) then raise exception 'not a member'; end if;
  select * into r from rooms where id = p_room;
  update room_members set submitted_at = now(), join_prompt = false
  where room_id = p_room and user_id = auth.uid() and submitted_at is null;
  first_time := found;
  if first_time and r.confirmed_date is null
     and (select count(*) from room_members where room_id = p_room) >= 2
     and not exists (select 1 from room_members where room_id = p_room and submitted_at is null) then
    for m in select user_id from room_members where room_id = p_room loop
      perform notify(m.user_id, 'all_submitted', p_room, null,
        jsonb_build_object('candidates', p_candidates, 'is_host', m.user_id = r.host_id));
    end loop;
    return true;
  end if;
  return false;
end $$;

create or replace function public.confirm_room(p_room uuid, p_date date, p_start int) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  snapshot jsonb;
  m record;
begin
  select * into r from rooms where id = p_room and host_id = auth.uid() and ended_at is null for update;
  if r.id is null then raise exception 'host only'; end if;
  if p_start < 0 or p_start > 1410 or p_start % 30 <> 0 then raise exception 'bad start'; end if;
  update rooms set confirmed_date = p_date, confirmed_start = p_start, confirmed_at = now(), reminded_at = null where id = p_room;
  delete from events where meeting_room_id = p_room and kind = 'meeting';
  snapshot := jsonb_build_object(
    'name', r.name, 'game', r.game, 'playtime', r.playtime_min,
    'members', (select coalesce(jsonb_agg(jsonb_build_object('name', display_name(user_id), 'host', user_id = r.host_id) order by joined_at), '[]'::jsonb)
                from room_members where room_id = p_room));
  for m in select user_id from room_members where room_id = p_room loop
    insert into events (user_id, kind, title, date, start_min, end_min, meeting_room_id, meeting)
    values (m.user_id, 'meeting', r.name, p_date, p_start, p_start + r.playtime_min, p_room, snapshot);
    if m.user_id <> auth.uid() then
      update room_members set confirm_seen_at = null where room_id = p_room and user_id = m.user_id;
      perform notify(m.user_id, 'confirmed', p_room, auth.uid(), jsonb_build_object('date', p_date, 'start', p_start, 'end', p_start + r.playtime_min));
    else
      update room_members set confirm_seen_at = now() where room_id = p_room and user_id = m.user_id;
    end if;
  end loop;
end $$;

create or replace function public._cancel_confirm(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  m record;
begin
  select * into r from rooms where id = p_room;
  delete from events where meeting_room_id = p_room and kind = 'meeting';
  update rooms set confirmed_date = null, confirmed_start = null, confirmed_at = null, reminded_at = null where id = p_room;
  update change_requests set status = 'renegotiated' where room_id = p_room and status = 'pending';
  update notifications set result = '다시 협의하기로 했어요', read_at = coalesce(read_at, now())
  where room_id = p_room and type = 'change_request' and result is null;
  update notifications set result = '확정이 취소됐어요'
  where room_id = p_room and type = 'confirmed' and result is null;
  for m in select user_id from room_members where room_id = p_room and user_id <> r.host_id loop
    perform notify(m.user_id, 'confirm_canceled', p_room, r.host_id);
  end loop;
end $$;
revoke execute on function public._cancel_confirm(uuid) from public, anon, authenticated;

create or replace function public.cancel_confirm(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from rooms where id = p_room and host_id = auth.uid() and confirmed_date is not null and ended_at is null) then
    raise exception 'host only';
  end if;
  perform _cancel_confirm(p_room);
end $$;

create or replace function public.request_change(p_room uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  req_id bigint;
begin
  select * into r from rooms where id = p_room and confirmed_date is not null and ended_at is null;
  if r.id is null or not is_member(p_room) then raise exception 'not allowed'; end if;
  if r.host_id = auth.uid() then raise exception '방장은 변경 요청을 보낼 수 없어요'; end if;
  select id into req_id from change_requests where room_id = p_room and user_id = auth.uid() and status = 'pending';
  if req_id is not null then
    update change_requests set reason = nullif(p_reason, ''), created_at = now() where id = req_id;
    update notifications set data = data || jsonb_build_object('reason', nullif(p_reason, '')), read_at = null, created_at = now()
    where type = 'change_request' and (data->>'request_id')::bigint = req_id;
  else
    insert into change_requests (room_id, user_id, reason) values (p_room, auth.uid(), nullif(p_reason, '')) returning id into req_id;
    perform notify(r.host_id, 'change_request', p_room, auth.uid(), jsonb_build_object('request_id', req_id, 'reason', nullif(p_reason, '')));
  end if;
  update notifications set result = '변경을 요청했어요', read_at = coalesce(read_at, now())
  where user_id = auth.uid() and room_id = p_room and type = 'confirmed' and result is null;
end $$;

-- 변경 요청 처리: p_keep = true면 그대로 두기, false면 다시 협의하기
create or replace function public.resolve_change(p_request bigint, p_keep boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  cr change_requests;
begin
  select c.* into cr from change_requests c join rooms r on r.id = c.room_id
  where c.id = p_request and r.host_id = auth.uid() and c.status = 'pending';
  if cr.id is null then raise exception 'not allowed'; end if;
  if p_keep then
    update change_requests set status = 'kept' where id = p_request;
    update notifications set result = '그대로 두기로 했어요', read_at = coalesce(read_at, now())
    where type = 'change_request' and (data->>'request_id')::bigint = p_request;
    perform notify(cr.user_id, 'change_kept', cr.room_id, auth.uid());
  else
    perform _cancel_confirm(cr.room_id);
  end if;
end $$;

-- ───────────────────────── 친구 ─────────────────────────
create or replace function public.find_user(p_nick text, p_tag text) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  p profiles;
  f friendships;
begin
  select * into p from profiles where nickname = p_nick and tag = p_tag;
  if p.id is null then return json_build_object('status', 'not_found'); end if;
  if p.id = auth.uid() then return json_build_object('status', 'self'); end if;
  select * into f from friendships where least(requester, addressee) = least(p.id, auth.uid()) and greatest(requester, addressee) = greatest(p.id, auth.uid());
  return json_build_object(
    'status', case
      when f.id is null then 'ok'
      when f.status = 'accepted' then 'friend'
      when f.requester = auth.uid() then 'sent'
      else 'received' end,
    'user', json_build_object('id', p.id, 'nickname', p.nickname, 'tag', p.tag, 'avatar_url', p.avatar_url)
  );
end $$;

create or replace function public.send_friend_request(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  f friendships;
  fid bigint;
begin
  if p_user = auth.uid() then return 'self'; end if;
  select * into f from friendships where least(requester, addressee) = least(p_user, auth.uid()) and greatest(requester, addressee) = greatest(p_user, auth.uid());
  if f.id is not null then
    if f.status = 'accepted' then return 'friend'; end if;
    if f.requester = auth.uid() then return 'sent'; end if;
    update friendships set status = 'accepted' where id = f.id; -- 상대도 나에게 요청했으면 바로 친구
    update notifications set result = '수락했어요 · 이제 친구예요', read_at = coalesce(read_at, now())
    where user_id = auth.uid() and type = 'friend_request' and (data->>'friendship_id')::bigint = f.id;
    return 'accepted';
  end if;
  -- 상대가 나를 차단했으면 아무 일도 하지 않음 (알리지 않음)
  if exists (select 1 from blocks where blocker = p_user and blocked = auth.uid()) then return 'sent'; end if;
  delete from blocks where blocker = auth.uid() and blocked = p_user;
  insert into friendships (requester, addressee) values (auth.uid(), p_user) returning id into fid;
  perform notify(p_user, 'friend_request', null, auth.uid(), jsonb_build_object('friendship_id', fid));
  return 'sent';
end $$;

create or replace function public.respond_friend(p_id bigint, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from friendships where id = p_id and addressee = auth.uid() and status = 'pending') then
    raise exception 'not allowed';
  end if;
  if p_accept then
    update friendships set status = 'accepted' where id = p_id;
  else
    delete from friendships where id = p_id;
  end if;
  update notifications set result = case when p_accept then '수락했어요 · 이제 친구예요' else '거절했어요' end, read_at = coalesce(read_at, now())
  where user_id = auth.uid() and type = 'friend_request' and (data->>'friendship_id')::bigint = p_id;
end $$;

-- 보낸 요청 취소 · 친구 삭제
create or replace function public.remove_friendship(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  fid bigint;
begin
  delete from friendships
  where (requester = auth.uid() and addressee = p_user) or (addressee = auth.uid() and requester = p_user)
  returning id into fid;
  if fid is not null then
    delete from notifications where type = 'friend_request' and (data->>'friendship_id')::bigint = fid and result is null;
  end if;
end $$;

create or replace function public.block_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user = auth.uid() then return; end if;
  perform remove_friendship(p_user);
  insert into blocks (blocker, blocked) values (auth.uid(), p_user) on conflict do nothing;
end $$;

create or replace function public.unblock_user(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from blocks where blocker = auth.uid() and blocked = p_user;
$$;

-- ───────────────────────── 시간표 읽기 ─────────────────────────
-- 친구 시간표: 공개 범위에 따라 제목을 숨김. "이 모임에서만" 일정은 빼고, 루틴은 보내지 않음
create or replace function public.friend_calendar(p_friend uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  vis text;
begin
  if not is_friend(p_friend) then raise exception 'not a friend'; end if;
  select visibility into vis from user_settings where user_id = p_friend;
  if vis = 'private' then
    return json_build_object('visibility', vis, 'events', '[]'::json, 'day_offs', '[]'::json);
  end if;
  return json_build_object(
    'visibility', vis,
    'events', (select coalesce(json_agg(json_build_object(
        'id', id, 'kind', kind, 'title', case when vis = 'title' then title end,
        'date', date, 'start_min', start_min, 'end_min', end_min,
        'repeat_days', repeat_days, 'repeat_until', repeat_until, 'exceptions', exceptions)), '[]'::json)
      from events where user_id = p_friend and scope_room_id is null),
    'day_offs', (select coalesce(json_agg(date), '[]'::json) from day_offs where user_id = p_friend)
  );
end $$;

-- 모임방 멤버들의 "불가능" 시간 (제목 없이)
create or replace function public.room_busy(p_room uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  r rooms;
begin
  if not is_member(p_room) then raise exception 'not a member'; end if;
  select * into r from rooms where id = p_room;
  return (
    select coalesce(json_agg(json_build_object(
      'user_id', m.user_id,
      'events', (select coalesce(json_agg(json_build_object(
          'id', e.id, 'kind', e.kind, 'date', e.date, 'start_min', e.start_min, 'end_min', e.end_min,
          'repeat_days', e.repeat_days, 'repeat_until', e.repeat_until, 'exceptions', e.exceptions)), '[]'::json)
        from events e
        where e.user_id = m.user_id
          and (e.scope_room_id is null or e.scope_room_id = p_room)
          and (e.meeting_room_id is distinct from p_room)
          and e.date <= r.range_end + 1
          and (e.repeat_days is not null or e.date >= r.range_start - 1)),
      'day_offs', (select coalesce(json_agg(d.date), '[]'::json) from day_offs d
        where d.user_id = m.user_id and d.date between r.range_start - 1 and r.range_end + 1)
    )), '[]'::json)
    from room_members m where m.room_id = p_room
  );
end $$;

-- ───────────────────────── 탈퇴 ─────────────────────────
create or replace function public.withdraw_preview() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'rooms', (select count(*) from room_members m join rooms r on r.id = m.room_id where m.user_id = auth.uid() and r.ended_at is null),
    'host_rooms', (select count(*) from rooms r where r.host_id = auth.uid() and r.ended_at is null
                   and exists (select 1 from room_members m where m.room_id = r.id and m.user_id <> auth.uid()))
  );
$$;

create or replace function public.withdraw() returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  m record;
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  for m in select room_id from room_members rm join rooms r on r.id = rm.room_id where rm.user_id = uid and r.ended_at is null loop
    perform _remove_member(m.room_id, uid, true);
  end loop;
  update rooms set host_id = null where host_id = uid;
  delete from auth.users where id = uid;
end $$;

-- ───────────────────────── 웹 푸시 보내기 ─────────────────────────
-- app_config에 push_url(배포 주소/api/push)과 push_secret을 넣으면 알림이 생길 때 푸시를 보냅니다.
create or replace function public.dispatch_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  url text;
  secret text;
begin
  select value into url from app_config where key = 'push_url';
  select value into secret from app_config where key = 'push_secret';
  if url is null then return new; end if;
  perform net.http_post(
    url := url,
    body := jsonb_build_object('id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', coalesce(secret, ''))
  );
  return new;
exception when others then
  return new;
end $$;

create trigger on_notification_created after insert on public.notifications
for each row execute function public.dispatch_push();

-- ───────────────────────── 예약 작업 (5분마다) ─────────────────────────
create or replace function public.run_jobs() returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  m record;
  starts timestamptz;
begin
  -- 1. 30분 전 리마인더
  for r in select * from rooms where confirmed_date is not null and ended_at is null and reminded_at is null loop
    starts := (r.confirmed_date::timestamp + make_interval(mins => r.confirmed_start)) at time zone 'Asia/Seoul';
    if now() >= starts - interval '30 minutes' and now() < starts then
      for m in select user_id from room_members where room_id = r.id loop
        perform notify(m.user_id, 'reminder', r.id, null, jsonb_build_object('date', r.confirmed_date, 'start', r.confirmed_start));
      end loop;
      update rooms set reminded_at = now() where id = r.id;
    end if;
  end loop;

  -- 2. 들어온 지 2일 지나도 미기입
  for m in
    select rm.room_id, rm.user_id from room_members rm join rooms ro on ro.id = rm.room_id
    where rm.submitted_at is null and rm.reminded_at is null and rm.joined_at < now() - interval '2 days'
      and ro.confirmed_date is null and ro.ended_at is null
  loop
    perform notify(m.user_id, 'submit_reminder', m.room_id, null);
    update room_members set reminded_at = now() where room_id = m.room_id and user_id = m.user_id;
  end loop;

  -- 3. 개설 2주: 미기입자에게 협의 기간 끝, 방장에게 미기입자 명단 + 유지 팝업
  for r in select * from rooms where confirmed_date is null and ended_at is null and deadline_notified_at is null and created_at < now() - interval '14 days' loop
    for m in select user_id from room_members where room_id = r.id and submitted_at is null and user_id <> r.host_id loop
      perform notify(m.user_id, 'deadline_member', r.id, null);
    end loop;
    if not r.kept then
      perform notify(r.host_id, 'deadline_host', r.id, null, jsonb_build_object(
        'pending', (select coalesce(jsonb_agg(display_name(user_id)), '[]'::jsonb) from room_members where room_id = r.id and submitted_at is null)));
    end if;
    update rooms set deadline_notified_at = now() where id = r.id;
  end loop;

  -- 4. 시작 + 플레이타임 + 하루가 지나면 지난 모임으로
  update rooms set ended_at = now()
  where confirmed_date is not null and ended_at is null
    and ((confirmed_date::timestamp + make_interval(mins => confirmed_start + playtime_min)) at time zone 'Asia/Seoul') + interval '1 day' < now();

  -- 5. 읽은 지 30일 지난 알림 지우기
  delete from notifications where read_at is not null and read_at < now() - interval '30 days';
end $$;
revoke execute on function public.run_jobs() from public, anon, authenticated;

select cron.schedule('moa-jobs', '*/5 * * * *', 'select public.run_jobs()');
