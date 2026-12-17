-- 회차 플레이 시간(분)을 직접 넣는 칸. 시작~끝 시간이 있는 회차(일정에서 자동으로 들어온 것 포함)는
-- 그 시간이 우선이고, 시간이 없는 회차만 이 값을 씀. 수집(records_sync)은 이 칸을 건드리지 않음.
alter table public.record_plays add column if not exists play_minutes smallint
  check (play_minutes between 1 and 2880);
