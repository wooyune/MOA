-- 0044: 의견 보내기 (Moa 2.0 2차). 회원이 보내고, 운영자가 상태를 바꾸고 답변함. 0043 다음에 적용
-- 기존 표는 바꾸지 않음(답변 때 notifications에 한 줄만 더함). 처음에는 비활성. 되돌리기는 supabase/rollback/0044.sql

create table public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade, -- 운영자 화면에는 내보내지 않음
  kind text not null check (kind in ('bug', 'idea', 'pain', 'other')),
  screen text not null check (screen in ('home', 'avail', 'room', 'records', 'friends', 'notifications', 'account', 'unknown')),
  body text not null check (char_length(body) between 5 and 1000),
  wide boolean not null, -- PC 너비(768px 이상)에서 보냄
  want_reply boolean not null,
  status text not null default 'new' check (status in ('new', 'reviewing', 'planned', 'done')),
  dup_of bigint references public.feedback(id) on delete set null, -- 같은 의견의 원본. 한 단계만, 상태는 원본을 따라감
  reply text check (char_length(reply) between 1 and 1000),
  replied_at timestamptz, -- 처음 답한 때
  done_at timestamptz,
  created_at timestamptz not null default now(),
  check (dup_of <> id)
);
create index feedback_user on public.feedback (user_id, created_at);
create index feedback_dup on public.feedback (dup_of) where dup_of is not null;
alter table public.feedback enable row level security;
revoke all on public.feedback from public, anon, authenticated, service_role; -- 아래 함수로만

insert into public.feature_flags(key) values ('feedback');

-- 앞뒤 빈칸·줄바꿈을 뺌
create function public._trim(p text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(p, '^\s+|\s+$', '', 'g')
$$;

/* ok | same(1분 안에 같은 내용: 이미 받음) | limit(한국 날짜로 하루 5개) */
create function public.send_feedback(p_kind text, p_screen text, p_body text, p_wide boolean, p_reply boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); b text := public._trim(p_body);
begin
  if u is null or not public._feature('feedback', u) then raise exception 'feedback closed' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('bug', 'idea', 'pain', 'other')
    or p_screen is null or p_screen not in ('home', 'avail', 'room', 'records', 'friends', 'notifications', 'account', 'unknown')
    or b is null or char_length(b) not between 5 and 1000 then
    raise exception 'invalid feedback' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || u, 0)); -- 동시에 보내도 하나씩 셈
  if exists (select 1 from public.feedback where user_id = u and body = b and created_at > now() - interval '1 minute') then return 'same'; end if;
  if (select count(*) from public.feedback where user_id = u and created_at >= public.kst_today()::timestamp at time zone 'Asia/Seoul') >= 5 then return 'limit'; end if;
  insert into public.feedback(user_id, kind, screen, body, wide, want_reply)
    values (u, p_kind, p_screen, b, coalesce(p_wide, false), coalesce(p_reply, false));
  return 'ok';
end $$;

/* 내가 보낸 것만, 최근 100개. 기능을 꺼도 볼 수 있음 */
create function public.my_feedback() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'screen', f.screen, 'body', f.body, 'status', f.status,
      'want_reply', f.want_reply, 'reply', f.reply, 'created_at', f.created_at) order by f.id desc), '[]'::jsonb)
    from (select * from public.feedback where user_id = auth.uid() order by id desc limit 100) f
$$;

-- ── 운영자(owner) ──
/* 최근 것부터 50개. 보낸 사람은 내보내지 않음 */
create function public.admin_feedback(p_status text default null, p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._admin(true);
  if p_status not in ('new', 'reviewing', 'planned', 'done') then raise exception 'invalid status' using errcode = '22023'; end if;
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'screen', f.screen, 'body', f.body, 'wide', f.wide, 'want_reply', f.want_reply,
        'status', f.status, 'dup_of', f.dup_of, 'dups', (select count(*) from public.feedback d where d.dup_of = f.id), 'reply', f.reply, 'created_at', f.created_at) order by f.id desc), '[]'::jsonb)
      from (select * from public.feedback where (p_status is null or status = p_status) and (p_before is null or id < p_before) order by id desc limit 50) f),
    'counts', (select jsonb_build_object('new', count(*) filter (where status = 'new'), 'reviewing', count(*) filter (where status = 'reviewing'),
        'planned', count(*) filter (where status = 'planned'), 'done', count(*) filter (where status = 'done')) from public.feedback));
end $$;

/* 상태와 묶음을 함께 정함. p_dup가 있으면 원본의 상태를 따라가고 p_status는 쓰지 않음 */
create function public.admin_feedback_set(p_id bigint, p_status text, p_dup bigint) returns void language plpgsql security definer set search_path = '' as $$
declare f public.feedback; s text := p_status;
begin
  perform public._admin(true);
  perform pg_advisory_xact_lock(hashtextextended('feedback_set', 0)); -- 서로 묶는 일이 겹치지 않게
  select * into f from public.feedback where id = p_id;
  if f.id is null or s is null or s not in ('new', 'reviewing', 'planned', 'done') then raise exception 'invalid feedback' using errcode = '22023'; end if;
  if p_dup is not null then
    select status into s from public.feedback where id = p_dup and dup_of is null and id <> p_id;
    if s is null or exists (select 1 from public.feedback where dup_of = p_id) then raise exception 'invalid duplicate' using errcode = '22023'; end if;
  end if;
  update public.feedback set dup_of = p_dup where id = p_id;
  update public.feedback set status = s, done_at = case when s = 'done' then now() end where (id = p_id or dup_of = p_id) and status <> s;
  if f.dup_of is distinct from p_dup then perform public._log('feedback_dup', p_id || ':' || coalesce(p_dup::text, '')); end if;
  if f.status <> s then perform public._log('feedback_status', p_id || ':' || s); end if;
end $$;

/* 첫 답변만 알림을 보냄. 알림에 본문은 넣지 않음 */
create function public.admin_feedback_reply(p_id bigint, p_text text) returns void language plpgsql security definer set search_path = '' as $$
declare f public.feedback; t text := public._trim(p_text);
begin
  perform public._admin(true);
  select * into f from public.feedback where id = p_id for update;
  if f.id is null or not f.want_reply or t is null or char_length(t) not between 1 and 1000 then raise exception 'invalid reply' using errcode = '22023'; end if;
  if f.reply = t then return; end if;
  update public.feedback set reply = t, replied_at = coalesce(replied_at, now()) where id = p_id;
  perform public._log('feedback_reply', p_id::text);
  if f.reply is null then perform public.notify(f.user_id, 'feedback_reply', null, null, '{}'::jsonb); end if;
end $$;

/* 0043에 완료한 지 1년 지난 의견 지우기를 더함 */
create or replace function public.ops_nightly() returns void language sql security definer set search_path = '' as $$
  delete from public.admin_log where at < now() - interval '1 year';
  delete from public.feedback where status = 'done' and done_at < now() - interval '1 year';
$$;

revoke all on function public._trim(text), public.send_feedback(text, text, text, boolean, boolean), public.my_feedback(),
  public.admin_feedback(text, bigint), public.admin_feedback_set(bigint, text, bigint), public.admin_feedback_reply(bigint, text)
  from public, anon, authenticated, service_role;
grant execute on function public.send_feedback(text, text, text, boolean, boolean), public.my_feedback(),
  public.admin_feedback(text, bigint), public.admin_feedback_set(bigint, text, bigint), public.admin_feedback_reply(bigint, text)
  to authenticated;
