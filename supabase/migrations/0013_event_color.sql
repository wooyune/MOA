-- 홈 캘린더 일정 색 (null = 회색 기본)
alter table public.events add column if not exists color text check (color in ('red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'));
