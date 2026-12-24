-- 0045: 새 소식 (Moa 2.0 2차). 운영자가 쓰고 회원이 ⋯ 메뉴에서 봄. 알림창과 푸시에는 넣지 않음. 0044 다음에 적용
-- 기존 표에는 user_settings.news_seen_at 칸 하나만 더함. 처음에는 비활성. 되돌리기는 supabase/rollback/0045.sql

create table public.announcements (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('notice', 'update')),
  title text not null check (char_length(title) between 1 and 40),
  body text not null check (char_length(body) between 1 and 2000),
  help text check (help ~ '^[a-z]{1,20}$'), -- 연결할 도움말(lib/guide.ts의 id). 화면이 모르는 이름이면 버튼이 안 보임
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz, -- 마지막으로 게시한 때. 고쳐도 그대로라 새 글로 돌아오지 않음
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check ((status = 'published') = (published_at is not null))
);
create index announcements_published on public.announcements (published_at desc) where status = 'published';
alter table public.announcements enable row level security;
revoke all on public.announcements from public, anon, authenticated, service_role; -- 아래 함수로만

-- 기본값이 적용한 때(뒤에 가입하면 가입한 때)라 예전 소식이 새 글로 쌓이지 않음
alter table public.user_settings add column news_seen_at timestamptz not null default now();

insert into public.feature_flags(key) values ('news');

-- ── 회원 ──
/* 0043에 안 읽은 소식 수를 더함 */
create or replace function public.my_features() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'keys', coalesce((select jsonb_agg(f.key order by f.key) from public.feature_flags f
      where auth.uid() is not null and public._feature(f.key, auth.uid())), '[]'::jsonb),
    'news', case when public._feature('news', auth.uid()) then
      (select count(*) from public.announcements a join public.user_settings s on s.user_id = auth.uid()
        where a.status = 'published' and a.published_at > s.news_seen_at) else 0 end)
$$;

create function public.news_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); seen timestamptz;
begin
  if u is null or not public._feature('news', u) then raise exception 'news closed' using errcode = '42501'; end if;
  select news_seen_at into seen from public.user_settings where user_id = u;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'title', a.title, 'body', a.body, 'help', a.help,
      'published_at', a.published_at, 'is_new', coalesce(a.published_at > seen, false)) order by a.published_at desc, a.id desc), '[]'::jsonb)
    from (select * from public.announcements where status = 'published' order by published_at desc, id desc limit 50) a);
end $$;

/* 본 목록에서 가장 늦게 게시된 때까지 읽음. 뒤로 가지 않고 지금을 넘지 않음 */
create function public.news_seen(p_until timestamptz) returns void language sql security definer set search_path = '' as $$
  update public.user_settings set news_seen_at = least(p_until, now()) where user_id = auth.uid() and p_until > news_seen_at
$$;

-- ── 운영자(owner) ──
/* 임시 저장이 먼저, 그다음 최근에 게시한 것부터 */
create function public.admin_news() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._admin(true);
  return (select coalesce(jsonb_agg(to_jsonb(a) order by a.published_at desc nulls first, a.id desc), '[]'::jsonb)
    from (select id, kind, title, body, help, status, published_at, updated_at from public.announcements order by published_at desc nulls first, id desc limit 200) a);
end $$;

/* p_id가 없으면 임시 저장으로 새로 만듦. 게시 중인 글이면 바로 바뀌어 보임 */
create function public.admin_news_save(p_id bigint, p_kind text, p_title text, p_body text, p_help text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare n bigint; t text := public._trim(p_title); b text := public._trim(p_body); h text := nullif(p_help, '');
begin
  perform public._admin(true);
  if p_kind is null or p_kind not in ('notice', 'update') or t is null or char_length(t) not between 1 and 40
    or b is null or char_length(b) not between 1 and 2000 or h !~ '^[a-z]{1,20}$' then
    raise exception 'invalid news' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.announcements(kind, title, body, help) values (p_kind, t, b, h) returning id into n;
  else
    update public.announcements set kind = p_kind, title = t, body = b, help = h, updated_at = now() where id = p_id returning id into n;
    if n is null then raise exception 'invalid news' using errcode = '22023'; end if;
  end if;
  perform public._log('news_save', n::text);
  return n;
end $$;

/* 게시·내리기. 내렸다 다시 게시하면 새 글 */
create function public.admin_news_publish(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin(true);
  if p_on is null or not exists (select 1 from public.announcements where id = p_id) then raise exception 'invalid news' using errcode = '22023'; end if;
  update public.announcements set status = case when p_on then 'published' else 'draft' end, published_at = case when p_on then now() end
    where id = p_id and (status = 'published') <> p_on;
  if found then perform public._log(case when p_on then 'news_on' else 'news_off' end, p_id::text); end if;
end $$;

revoke all on function public.news_list(), public.news_seen(timestamptz), public.admin_news(),
  public.admin_news_save(bigint, text, text, text, text), public.admin_news_publish(bigint, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.news_list(), public.news_seen(timestamptz), public.admin_news(),
  public.admin_news_save(bigint, text, text, text, text), public.admin_news_publish(bigint, boolean)
  to authenticated;
