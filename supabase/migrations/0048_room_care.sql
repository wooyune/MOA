-- 0048: 모임방 완성도 — 일정 재조율 요청 · 확정 뒤 일정 바꾸기 · 모임 안내 · 같은 멤버에게 다음 모임 알리기 · 연속 모임(회차) · 내 그룹
-- 0042까지 적용된 DB에 바로 적용할 수 있음(0043~0047과 서로 상관없음). 있던 줄은 고치거나 지우지 않음. 되돌리기는 supabase/rollback/0048.sql

-- ── 1) 일정 재조율 요청: 이미 응답한 사람에게 "이때 되는지" 다시 묻기 (확정 전, 방장 → 한 사람씩) ──
-- change_requests는 확정 뒤에 멤버가 방장에게 보내는 것이라 방향과 답이 달라 표를 나눔
create table public.recheck_requests (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms on delete cascade,
  user_id uuid,                                            -- 받는 회원. 게스트면 null
  guest_id uuid references public.room_guests on delete cascade,
  date date not null, start_min int not null, playtime_min int not null, -- 날짜만 맞추는 방은 0분부터 1440분
  status text not null default 'pending' check (status in ('pending', 'yes', 'other', 'no', 'closed')),
  created_at timestamptz not null default now(), answered_at timestamptz,
  check ((user_id is null) <> (guest_id is null)),
  foreign key (room_id, user_id) references public.room_members (room_id, user_id) on delete cascade
);
create index recheck_requests_room on public.recheck_requests (room_id, user_id);
create index recheck_requests_guest on public.recheck_requests (guest_id);
alter table public.recheck_requests enable row level security;
revoke all on public.recheck_requests from public, anon, authenticated, service_role;
grant select on public.recheck_requests to authenticated;
create policy "recheck 받은 사람과 방장" on public.recheck_requests for select to authenticated using (user_id = (select auth.uid())
  or exists (select 1 from public.rooms r where r.id = room_id and r.host_id = (select auth.uid())));
alter publication supabase_realtime add table public.recheck_requests;

-- 그 시간에 되는지: 낸 시간에서 안 되는 시간을 뺀 것. 날짜만 맞추는 방은 전날 밤에서 넘어온 새벽을 빼고 조금이라도 비면 됨 (lib/room.ts freeMaps와 같음)
create function public._fits(p_avail int4multirange, p_busy int4multirange, p_from int, p_len int) returns boolean language sql immutable set search_path = '' as $$
  select case when p_len < 1440 then int4range(p_from, p_from + p_len) <@ (p_avail - p_busy)
    else not isempty(int4multirange(int4range(p_from, p_from + 1440)) * (p_avail - p_busy
      - coalesce((select int4multirange(int4range(p_from, upper(a))) from unnest(p_avail) a where a @> p_from and a @> (p_from - 1) and upper(a) <= p_from + 720), '{}'::int4multirange))) end
$$;
create function public._guest_mr(p_guest uuid) returns int4multirange language sql stable set search_path = '' as $$
  select coalesce(range_agg(int4range((s.date - r.range_start) * 1440 + s.start_min, (s.date - r.range_start) * 1440 + s.end_min)), '{}'::int4multirange)
  from public.room_guests g join public.rooms r on r.id = g.room_id cross join lateral jsonb_to_recordset(g.slots) s(date date, start_min int, end_min int) where g.id = p_guest
$$;
-- p_who는 회원 id 또는 게스트 id
create function public._can_at(r public.rooms, p_who uuid, p_date date, p_start int, p_len int) returns boolean language sql stable set search_path = '' as $$
  select case when exists (select 1 from public.room_guests g where g.id = p_who)
    then public._fits(public._guest_mr(p_who), '{}', (p_date - r.range_start) * 1440 + p_start, p_len)
    else public._fits(public._avail_mr(r.id, p_who), public._busy_mr(r.id, p_who), (p_date - r.range_start) * 1440 + p_start, p_len) end
$$;
create function public._all_can(r public.rooms, p_date date, p_start int, p_len int) returns boolean language sql stable set search_path = '' as $$
  select public._room_complete(r) and not exists (select 1 from
    (select user_id w from public.room_members where room_id = r.id union all select id from public.room_guests where room_id = r.id) x
    where not public._can_at(r, x.w, p_date, p_start, p_len))
$$;

-- 보내기: 방장만, 이미 응답했고 그때 안 되는 사람에게만. 답을 기다리는 요청이 있거나, 같은 시간을 이미 물었거나, 오늘 세 번 물었으면 건너뜀. 보낸 수를 돌려줌
create function public.send_recheck(p_room uuid, p_date date, p_start int, p_who uuid[]) returns int language plpgsql security definer set search_path = '' as $$
declare r public.rooms; w record; q uuid; n int := 0; s int; l int;
begin
  select * into r from public.rooms where id = p_room and host_id = auth.uid() and confirmed_date is null and ended_at is null for update;
  if r.id is null then raise exception '방장만 확정 전에 요청할 수 있어요'; end if;
  s := case when r.use_time then p_start else 0 end; l := case when r.use_time then r.playtime_min else 1440 end;
  if p_date is null or p_date not between greatest(r.range_start, public.kst_today()) and r.range_end or s is null or s not between 0 and 1410 or s % 30 <> 0
    or (r.use_time and (p_date::timestamp + make_interval(mins => s)) at time zone 'Asia/Seoul' <= now()) then raise exception '날짜를 확인해 주세요'; end if;
  for w in select user_id id, false guest from public.room_members where room_id = p_room and user_id = any(p_who) and user_id <> r.host_id and submitted_at is not null
      union all select id, true from public.room_guests where room_id = p_room and id = any(p_who) and submitted_at is not null loop
    continue when public._can_at(r, w.id, p_date, s, l) or exists (select 1 from public.recheck_requests x where x.room_id = p_room and coalesce(x.user_id, x.guest_id) = w.id
        and ((x.status = 'pending' and x.date >= public.kst_today()) or (x.status <> 'closed' and x.date = p_date and x.start_min = s)))
      or (select count(*) from public.recheck_requests x where x.room_id = p_room and coalesce(x.user_id, x.guest_id) = w.id and (x.created_at at time zone 'Asia/Seoul')::date = public.kst_today()) >= 3;
    insert into public.recheck_requests (room_id, user_id, guest_id, date, start_min, playtime_min)
      values (p_room, case when not w.guest then w.id end, case when w.guest then w.id end, p_date, s, l) returning id into q;
    n := n + 1;
    if not w.guest then perform public.notify(w.id, 'recheck_request', p_room, r.host_id, jsonb_build_object('request_id', q, 'date', p_date, 'start', s, 'date_only', not r.use_time)); end if;
  end loop;
  return n;
end $$;
create function public.cancel_recheck(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.recheck_requests q set status = 'closed' from public.rooms r where q.id = p_id and r.id = q.room_id and r.host_id = auth.uid() and q.status = 'pending';
  if not found then raise exception '이미 끝난 요청이에요'; end if;
  update public.notifications set result = '방장이 요청을 취소했어요', read_at = coalesce(read_at, now()) where type = 'recheck_request' and data->>'request_id' = p_id::text and result is null;
end $$;

-- 답한 뒤 공통: 상태를 적고 방장에게 한 번 알림. ready = 이제 모두 되는 시간
create function public._recheck_done(q public.recheck_requests, r public.rooms, p_answer text) returns void language plpgsql set search_path = '' as $$
begin
  update public.recheck_requests set status = p_answer, answered_at = now() where id = q.id;
  perform public.notify(r.host_id, 'recheck_answer', r.id, q.user_id, jsonb_build_object('answer', p_answer, 'date', q.date, 'start', q.start_min, 'date_only', not r.use_time,
    'ready', p_answer = 'yes' and public._all_can(r, q.date, q.start_min, q.playtime_min))
    || case when q.guest_id is null then '{}'::jsonb else (select jsonb_build_object('actor_name', nickname) from public.room_guests where id = q.guest_id) end);
end $$;
create function public._recheck_open(q public.recheck_requests, r public.rooms, p_answer text) returns void language plpgsql stable set search_path = '' as $$
begin
  if p_answer is null or p_answer not in ('yes', 'other', 'no') then raise exception 'bad request'; end if;
  if q.id is null or q.status <> 'pending' or q.date < public.kst_today() or r.confirmed_date is not null or r.ended_at is not null then raise exception '이미 끝난 요청이에요'; end if;
end $$;

-- 회원의 답: 본인만. yes면 이 방에서 그 시간만 열림. 겹치는 개인 일정은 지우지 않고, 그 일정의 나머지 시간은 그대로 안 되는 시간으로 둠
create function public.answer_recheck(p_id uuid, p_answer text) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); q public.recheck_requests; r public.rooms; m public.room_members; e record; v public.response_days; a0 public.availability; z int4range;
  want int4multirange; cut int4multirange := '{}'; was text; ap boolean;
begin
  perform 1 from public.user_settings where user_id = me for update;
  select x.* into r from public.rooms x join public.recheck_requests y on y.room_id = x.id where y.id = p_id and y.user_id = me for update of x;
  select * into q from public.recheck_requests where id = p_id and user_id = me for update;
  perform public._recheck_open(q, r, p_answer);
  if p_answer = 'yes' then
    select * into m from public.room_members where room_id = r.id and user_id = me for update;
    want := int4multirange(int4range(q.start_min, q.start_min + q.playtime_min));   -- q.date 0시부터의 분
    select state into was from public.response_days where room_id = r.id and user_id = me and date = q.date;
    -- 겹치는 개인 일정: 그 일정이 있는 날에 "포함한 일정"으로 적음
    for e in select x.id, x.d, x.s, x.e from (
        select ev.id, d::date d, ev.start_min s, ev.end_min e from public.events ev, generate_series(q.date - 1, q.date + 1, interval '1 day') d
          where ev.user_id = me and ev.kind = 'personal' and ev.period_end_min is null and ev.scope_room_id is null and (not ev.all_day or ev.blocks_day)
            and case when coalesce(cardinality(ev.repeat_days), 0) = 0 then ev.date = d::date
              else d::date between ev.date and coalesce(ev.repeat_until, d::date) and extract(dow from d)::int = any(ev.repeat_days) and not d::date = any(coalesce(ev.exceptions, '{}')) end
        union all select ev.id, p.d, p.s, p.e from public.events ev cross join lateral public._period_days(ev, q.date - 1, q.date + 1) p
          where ev.user_id = me and ev.kind = 'personal' and ev.scope_room_id is null and (not ev.all_day or ev.blocks_day)) x
      where want && int4range((x.d - q.date) * 1440 + x.s, (x.d - q.date) * 1440 + x.e) loop
      select t.* into v from public.response_days t where t.room_id = r.id and t.user_id = me and t.date = e.d;
      ap := case when v.pinned then v.apply_events else m.apply_events end;
      continue when not ap or coalesce(v.keep, '[]') @> jsonb_build_array(jsonb_build_object('id', e.id, 'date', e.d, 's', e.s, 'e', e.e));
      insert into public.response_days (room_id, user_id, date, pinned, state, keep, apply_events)
        values (r.id, me, e.d, true, 'open', jsonb_build_array(jsonb_build_object('id', e.id, 'date', e.d, 's', e.s, 'e', e.e)), ap)
        on conflict (room_id, user_id, date) do update set pinned = true, keep = public.response_days.keep || excluded.keep, apply_events = excluded.apply_events;
      cut := cut + int4multirange(int4range((e.d - q.date) * 1440 + e.s, (e.d - q.date) * 1440 + e.e));
    end loop;
    cut := cut - want;
    -- 포함한 일정의 나머지 시간을 낸 시간에서 뺌
    for a0 in select * from public.availability a where a.room_id = r.id and a.user_id = me and a.kind = 'free'
        and cut && int4range((a.date - q.date) * 1440 + a.start_min, (a.date - q.date) * 1440 + a.end_min) order by a.id loop
      delete from public.availability where id = a0.id;
      for z in select unnest(int4multirange(int4range((a0.date - q.date) * 1440 + a0.start_min, (a0.date - q.date) * 1440 + a0.end_min)) - cut) loop
        insert into public.availability (room_id, user_id, date, start_min, end_min)
          values (r.id, me, q.date + floor(lower(z) / 1440.0)::int, lower(z) - floor(lower(z) / 1440.0)::int * 1440, upper(z) - floor(lower(z) / 1440.0)::int * 1440);
      end loop;
    end loop;
    -- 그날의 시간에 요청받은 시간을 더함. 불가능·안 정함이던 날은 요청받은 시간만
    if coalesce(was, 'open') = 'open' then
      select want + coalesce(range_agg(int4range(a.start_min, a.end_min)), '{}') into want from public.availability a where a.room_id = r.id and a.user_id = me and a.date = q.date and a.kind = 'free';
    end if;
    delete from public.availability where room_id = r.id and user_id = me and date = q.date and kind = 'free';
    for z in select unnest(want) loop
      insert into public.availability (room_id, user_id, date, start_min, end_min) values (r.id, me, q.date, lower(z), upper(z));
    end loop;
    insert into public.response_days (room_id, user_id, date, pinned, state, apply_events) values (r.id, me, q.date, true, 'open', m.apply_events)
      on conflict (room_id, user_id, date) do update set pinned = true, state = 'open', apply_events = case when public.response_days.pinned then public.response_days.apply_events else excluded.apply_events end;
    if not public._can_at(r, me, q.date, q.start_min, q.playtime_min) then raise exception '확정된 다른 모임이나 불가능으로 정한 날과 겹쳐요. 내 응답 수정에서 확인해 주세요'; end if;
    perform public._touch_response(me, array[r.id]);
  end if;
  perform public._recheck_done(q, r, p_answer);
  update public.notifications set result = case p_answer when 'yes' then '된다고 답했어요' when 'other' then '다른 시간을 냈어요' else '어렵다고 답했어요' end, read_at = coalesce(read_at, now())
    where user_id = me and type = 'recheck_request' and data->>'request_id' = p_id::text and result is null;
end $$;

-- 게스트의 답: 서버(app/api/guest)만 부름. 브라우저의 인증값으로 본인을 확인
create function public.guest_recheck(p_code text, p_secret text, p_id uuid, p_answer text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.rooms; g public.room_guests; q public.recheck_requests; mr int4multirange; a int;
begin
  select * into r from public.rooms where invite_code = p_code for update;
  if not found or r.ended_at is not null then raise exception 'gone'; end if;
  select x.* into g from public.room_guests x join guest_private.sessions s on s.guest = x.id where x.room_id = r.id and s.browser_hash = sha256(convert_to(p_secret, 'UTF8')) for update of x;
  if not found then raise exception 'invalid'; end if;
  select * into q from public.recheck_requests where id = p_id and guest_id = g.id for update;
  perform public._recheck_open(q, r, p_answer);
  if p_answer = 'yes' then
    a := (q.date - r.range_start) * 1440 + q.start_min;
    mr := public._guest_mr(g.id) + int4multirange(int4range(a, a + q.playtime_min));
    update public.room_guests set slots = (select jsonb_agg(jsonb_build_object('date', r.range_start + d, 'start_min', greatest(lower(z), d * 1440) - d * 1440, 'end_min', least(upper(z), (d + 1) * 1440) - d * 1440) order by z, d)
      from unnest(mr) z, generate_series(lower(z) / 1440, (upper(z) - 1) / 1440) d) where id = g.id;
  end if;
  perform public._recheck_done(q, r, p_answer);
end $$;

-- 확정되거나 조건이 바뀌면 남은 요청을 닫음
create function public._close_rechecks() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.notifications n set result = '일정 조건이 바뀌어서 끝난 요청이에요' from public.recheck_requests q
    where q.room_id = new.id and q.status = 'pending' and n.type = 'recheck_request' and n.data->>'request_id' = q.id::text and n.result is null;
  update public.recheck_requests set status = 'closed' where room_id = new.id and status = 'pending';
  return null;
end $$;
create trigger rooms_close_rechecks after update of confirmed_date, ended_at, playtime_min, use_time, host_id on public.rooms for each row
  when ((old.confirmed_date, old.ended_at, old.playtime_min, old.use_time, old.host_id) is distinct from (new.confirmed_date, new.ended_at, new.playtime_min, new.use_time, new.host_id))
  execute function public._close_rechecks();

-- ── 2) 모임 안내: 장소 · 링크 · 비용 · 준비물 · 공지 (모두 선택). 참여자만 봄. 초대 미리보기(invite_preview)에는 나가지 않음 ──
create table public.room_info (
  room_id uuid primary key references public.rooms on delete cascade,
  place text check (char_length(place) between 1 and 60),
  link text check (char_length(link) <= 300 and link ~ '^https?://[^[:space:]]+$'),
  cost text check (char_length(cost) between 1 and 40),
  bring text check (char_length(bring) between 1 and 200),
  notice text check (char_length(notice) between 1 and 500),
  updated_at timestamptz not null default now()
);
alter table public.room_info enable row level security;
revoke all on public.room_info from public, anon, authenticated, service_role;
grant select on public.room_info to authenticated;
create policy "room_info 참여자 읽기" on public.room_info for select to authenticated using (public.is_member(room_id));
alter publication supabase_realtime add table public.room_info;

-- 저장: 방장만, 끝나기 전. 알리기는 확정된 모임에서만, 안 읽은 같은 알림이 있는 사람에게는 다시 보내지 않음. 알린 수를 돌려줌
create function public.set_room_info(p_room uuid, p_info jsonb, p_notify boolean default false) returns int language plpgsql security definer set search_path = '' as $$
declare r public.rooms; i public.room_info; u uuid; n int := 0;
begin
  select * into r from public.rooms where id = p_room and host_id = auth.uid() and ended_at is null for update;
  if r.id is null then raise exception '방장만 끝나지 않은 모임의 안내를 바꿀 수 있어요'; end if;
  i.place := nullif(btrim(p_info->>'place'), ''); i.link := nullif(btrim(p_info->>'link'), ''); i.cost := nullif(btrim(p_info->>'cost'), '');
  i.bring := nullif(btrim(p_info->>'bring'), ''); i.notice := nullif(btrim(p_info->>'notice'), '');
  if i.link !~ '^https?://[^[:space:]]+$' then raise exception '링크는 https://로 시작하는 주소를 넣어 주세요'; end if;
  if char_length(i.place) > 60 or char_length(i.link) > 300 or char_length(i.cost) > 40 or char_length(i.bring) > 200 or char_length(i.notice) > 500 then raise exception '글자 수를 확인해 주세요'; end if;
  if exists (select 1 from public.room_info x where x.room_id = p_room and (x.place, x.link, x.cost, x.bring, x.notice) is not distinct from (i.place, i.link, i.cost, i.bring, i.notice)) then return 0; end if;
  if coalesce(i.place, i.link, i.cost, i.bring, i.notice) is null then
    delete from public.room_info where room_id = p_room;
    return 0;
  end if;
  insert into public.room_info values (p_room, i.place, i.link, i.cost, i.bring, i.notice, now())
    on conflict (room_id) do update set place = excluded.place, link = excluded.link, cost = excluded.cost, bring = excluded.bring, notice = excluded.notice, updated_at = now();
  if p_notify and r.confirmed_date is not null then
    for u in select m.user_id from public.room_members m where m.room_id = p_room and m.user_id <> r.host_id
        and not exists (select 1 from public.notifications x where x.user_id = m.user_id and x.room_id = p_room and x.type = 'room_info' and x.read_at is null) loop
      perform public.notify(u, 'room_info', p_room, r.host_id); n := n + 1;
    end loop;
  end if;
  return n;
end $$;

-- ── 3) 확정한 채로 날짜·시간 바꾸기(시간 미정이던 모임에 시간 넣기 포함). 멤버 캘린더의 일정도 함께 바뀌고 알림은 한 번 ──
create function public.change_confirmed(p_room uuid, p_date date, p_start int default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  select * into r from public.rooms where id = p_room and host_id = auth.uid() and confirmed_date is not null and ended_at is null for update;
  if r.id is null then raise exception '방장만 확정된 일정을 바꿀 수 있어요'; end if;
  if p_date is null or p_date not between public.kst_today() and public.kst_today() + 366 then raise exception '날짜를 확인해 주세요'; end if;
  if p_start is not null and (p_date::timestamp + make_interval(mins => p_start)) at time zone 'Asia/Seoul' <= now() then raise exception '이미 지난 시간이에요'; end if;
  if r.confirmed_date = p_date and r.use_time = (p_start is not null) and (p_start is null or r.confirmed_start = p_start) then return; end if;
  update public.notifications set result = '일정이 바뀌었어요', read_at = coalesce(read_at, now()) where room_id = p_room and type = 'confirmed' and result is null;
  update public.notifications set result = '일정을 바꿨어요', read_at = coalesce(read_at, now()) where room_id = p_room and type = 'change_request' and result is null;
  update public.change_requests set status = 'renegotiated' where room_id = p_room and status = 'pending';
  update public.rooms set use_time = p_start is not null where id = p_room and use_time <> (p_start is not null);
  perform public._confirm_room(p_room, p_date, coalesce(p_start, 0));
  update public.notifications set data = data || '{"changed":true}' where room_id = p_room and type = 'confirmed' and result is null and created_at = now();
end $$;

-- 확정된 뒤에 들어온 회원이 자기 캘린더에 넣기. 이미 있으면 그대로
create function public.add_my_meeting(p_room uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.rooms; me uuid := auth.uid();
begin
  select x.* into r from public.rooms x join public.room_members m on m.room_id = x.id and m.user_id = me where x.id = p_room and x.confirmed_date is not null and x.ended_at is null for update of x;
  if r.id is null then raise exception '확정된 모임이 아니에요'; end if;
  if exists (select 1 from public.events where user_id = me and meeting_room_id = p_room and kind = 'meeting') then return; end if;
  insert into public.events (user_id, kind, title, date, start_min, end_min, meeting_room_id, meeting, all_day, blocks_day)
  values (me, 'meeting', r.name, r.confirmed_date, r.confirmed_start, case when r.use_time then r.confirmed_start + r.playtime_min else 1440 end, p_room,
    jsonb_build_object('name', r.name, 'game', r.game, 'playtime', r.playtime_min, 'members', (select jsonb_agg(jsonb_build_object('name', public.display_name(user_id), 'host', user_id = r.host_id) order by joined_at)
      from public.room_members where room_id = p_room)), not r.use_time, not r.use_time);
end $$;

-- ── 4) 다음 모임 ──
-- 친구가 아닌 사람에게는 초대 알림만 보냄(본인이 들어와야 참여). 지금 나와 같은 모임방에 있는 사람만. 친구는 전처럼 invite_friends
create function public._shares_room(p_me uuid, p_other uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.room_members a join public.room_members b on b.room_id = a.room_id where a.user_id = p_me and b.user_id = p_other)
$$;
create function public.invite_past_members(p_room uuid, p_users uuid[]) returns int language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r public.rooms; u uuid; n int := 0;
begin
  select * into r from public.rooms where id = p_room and host_id = me and confirmed_date is null and ended_at is null for update;
  if r.id is null then raise exception '방장만 확정 전에 초대할 수 있어요'; end if;
  for u in select distinct x from unnest(p_users) x where x <> me and public._shares_room(me, x)
      and not exists (select 1 from public.room_members m where m.room_id = p_room and m.user_id = x)
      and not exists (select 1 from public.room_bans m where m.user_id = x and m.room_id = p_room)
      and not exists (select 1 from public.blocks b where (b.blocker = x and b.blocked = me) or (b.blocker = me and b.blocked = x))
      and not exists (select 1 from public.notifications m where m.user_id = x and m.type = 'next_room' and m.room_id = p_room)
      and (select count(*) from public.notifications m where m.user_id = x and m.type = 'next_room' and m.actor_id = me and m.created_at > now() - interval '1 day') < 3 loop
    perform public.notify(u, 'next_room', p_room, me, jsonb_build_object('code', r.invite_code)); n := n + 1;
  end loop;
  return n;
end $$;

-- 연속 모임(회차): 방장이 지정한 방에만 값이 있음. 목록은 각자 들어가 있는 방만 보임(rooms 보안 규칙 그대로)
alter table public.rooms add column series_id uuid, add column episode int check (episode between 1 and 999),
  add constraint rooms_series_pair check ((series_id is null) = (episode is null));
create unique index rooms_series_episode on public.rooms (series_id, episode) where series_id is not null;

-- p_episode null이면 해제. p_from을 주면 그 방(내가 방장)의 다음 회차로 이어 붙임. 끝난 방도 지정할 수 있음(다른 값은 바뀌지 않음). 정해진 회차를 돌려줌
create function public.set_room_series(p_room uuid, p_episode int default 1, p_from uuid default null) returns int language plpgsql security definer set search_path = '' as $$
declare r public.rooms; f public.rooms; s uuid; e int := p_episode;
begin
  perform 1 from public.rooms where id in (p_room, p_from) order by id for update;
  select * into r from public.rooms where id = p_room and host_id = auth.uid();
  if r.id is null then raise exception '방장만 회차를 정할 수 있어요'; end if;
  if p_from is not null then
    select * into f from public.rooms where id = p_from and host_id = auth.uid() and series_id is not null;
    if f.id is null or p_from = p_room then raise exception '방장만 다음 회차를 만들 수 있어요'; end if;
    if r.series_id = f.series_id then return r.episode; end if;
    s := f.series_id;
    perform pg_advisory_xact_lock(hashtext(s::text));
    select max(episode) + 1 into e from public.rooms where series_id = s;
  elsif e is not null then s := coalesce(r.series_id, gen_random_uuid());
  end if;
  if e not between 1 and 999 then raise exception '회차는 1부터 999까지예요'; end if;
  if exists (select 1 from public.rooms where series_id = s and episode = e and id <> p_room) then raise exception '이미 있는 회차예요'; end if;
  update public.rooms set series_id = s, episode = e where id = p_room;
  return e;
end $$;

-- 내 그룹: 기록의 "고정 멤버"(record_groups)를 그대로 씀. 친구뿐 아니라 지금 같은 모임방에 있는 회원도 넣을 수 있게 함
create function public.validate_group_people() returns trigger language plpgsql security invoker set search_path = '' as $$
declare p jsonb; seen text[] := '{}'; who uuid;
begin
  for p in select value from jsonb_array_elements(new.people) loop
    if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p->'name') is distinct from 'string' or char_length(trim(p->>'name')) not between 1 and 40
      or coalesce(p->>'role','') not in ('','player','gm','sub_gm','watch','etc') or p->>'id' is null or p->>'id' = any(seen) then raise exception 'invalid participant'; end if;
    seen := array_append(seen, p->>'id'); who := replace(p->>'id', 'local:', '')::uuid;
    continue when p->>'id' = 'local:' || who::text;
    if p->>'id' <> who::text or who = new.user_id or not (
      exists (select 1 from public.friendships f where f.status = 'accepted' and ((f.requester = new.user_id and f.addressee = who) or (f.addressee = new.user_id and f.requester = who)))
      or exists (select 1 from public.room_members a join public.room_members b on b.room_id = a.room_id where a.user_id = new.user_id and b.user_id = who)
      or (tg_op = 'UPDATE' and old.people @> jsonb_build_array(jsonb_build_object('id', who)))) then raise exception 'invalid friend'; end if;
  end loop;
  return new;
end $$;
drop trigger group_members on public.record_groups;
create trigger group_members before insert or update of people on public.record_groups for each row execute function public.validate_group_people();

-- ── 5) 게스트 화면에도 나에게 온 요청과 모임 안내 ──
do $$ declare f text := pg_get_functiondef('public.guest_access(text,text,text,text,jsonb)'::regprocedure); g text; begin
  g := replace(f, '''session'',token,', '''asks'',(select coalesce(jsonb_agg(jsonb_build_object(''id'',q.id,''date'',q.date,''start_min'',q.start_min,''playtime_min'',q.playtime_min,''status'',q.status) order by q.created_at),''[]'') from public.recheck_requests q where q.guest_id=g.id and q.status=''pending''),''info'',(select to_jsonb(i)-''room_id''-''updated_at'' from public.room_info i where i.room_id=r.id),''session'',token,');
  if g = f then raise exception 'guest_access가 바뀌어서 고치지 못함'; end if; execute g; end $$;

do $$ declare f text; begin
  foreach f in array array['_fits(int4multirange,int4multirange,int,int)','_guest_mr(uuid)','_can_at(public.rooms,uuid,date,int,int)','_all_can(public.rooms,date,int,int)','_close_rechecks()',
      '_recheck_done(public.recheck_requests,public.rooms,text)','_recheck_open(public.recheck_requests,public.rooms,text)','guest_recheck(text,text,uuid,text)','_shares_room(uuid,uuid)','validate_group_people()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated, service_role'; end loop;
  grant execute on function public.guest_recheck(text,text,uuid,text) to service_role;
  foreach f in array array['send_recheck(uuid,date,int,uuid[])','cancel_recheck(uuid)','answer_recheck(uuid,text)','set_room_info(uuid,jsonb,boolean)','change_confirmed(uuid,date,int)','add_my_meeting(uuid)','invite_past_members(uuid,uuid[])','set_room_series(uuid,int,uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, service_role'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;
notify pgrst, 'reload schema';
