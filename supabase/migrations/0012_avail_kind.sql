-- 모임방 시간: 'free' = 비는 시간(루틴·직접 고친 것), 'start' = 플레이 시간이 모자라도 시작해도 된다고 직접 푼 칸(빗금 풀기)
alter table public.availability add column if not exists kind text not null default 'free' check (kind in ('free', 'start'));
