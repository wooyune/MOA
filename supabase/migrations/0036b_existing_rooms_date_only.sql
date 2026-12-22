-- 이미 만든 협의 중인 방을 날짜만 맞추기로 바꿈 (이누 요청, 앱 배포 뒤 한 번 실행).
-- 확정됐거나 끝난 방은 정해진 시간이 있어 그대로 둠. 멤버가 넣은 시간·플레이 시간은 지우지 않음.
update public.rooms set use_time = false where confirmed_date is null and ended_at is null;
