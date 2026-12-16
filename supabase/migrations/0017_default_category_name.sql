-- 카테고리 없는 일정("기본")의 이름을 사람마다 바꿀 수 있게 함. null이면 "기본"
alter table public.user_settings
  add column if not exists default_category_name text
  check (default_category_name is null or char_length(btrim(default_category_name)) between 1 and 10);
