-- 일정 메모 (간단한 메모, 200자). 나만 봄: 친구(friend_calendar)·모임방(room_busy)은 정해 둔 칸만 돌려줘서 메모는 안 나감
alter table public.events
  add column if not exists memo text check (memo is null or char_length(memo) <= 200);
