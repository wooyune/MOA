-- 0045 되돌리기: 새 소식을 없앰. user_settings에서는 더했던 칸 하나만 지움
-- 뒤 번호(0046~)를 적용했으면 그것부터 되돌림. 쓴 소식을 되살릴 수 없으니 실행하기 전에 announcements를 내보내 둠
create or replace function public.my_features() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('keys', coalesce((select jsonb_agg(f.key order by f.key) from public.feature_flags f
    where auth.uid() is not null and public._feature(f.key, auth.uid())), '[]'::jsonb))
$$;
drop function public.admin_news_publish(bigint, boolean), public.admin_news_save(bigint, text, text, text, text), public.admin_news(),
  public.news_seen(timestamptz), public.news_list();
alter table public.user_settings drop column news_seen_at;
drop table public.announcements;
delete from public.feature_flags where key = 'news';
