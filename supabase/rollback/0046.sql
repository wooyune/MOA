-- 0046 되돌리기: 이용 통계를 없앰. 회원·방·게스트 표는 건드리지 않고 붙였던 트리거만 뗌
-- 뒤 번호(0047~)를 적용했으면 그것부터 되돌림. 모은 통계는 되살릴 수 없으니 실행하기 전에 stat_daily를 내보내 둠
drop trigger stats_rooms on public.rooms;
drop trigger stats_members on public.room_members;
drop trigger stats_guests on public.room_guests;
create or replace function public.ops_nightly() returns void language sql security definer set search_path = '' as $$
  delete from public.admin_log where at < now() - interval '1 year';
  delete from public.feedback where status = 'done' and done_at < now() - interval '1 year';
$$;
drop function public.stats_guest_signup(uuid, text[]), public.track_day(boolean), public._stats_roll(date), public._stats_covered(date, date),
  public._stats_guests(), public._stats_members(), public._stats_rooms(), public._stats_seen(uuid), public._stats_on(uuid);
drop table public.stat_daily, public.stat_guests, public.stat_members, public.stat_rooms, public.stat_days;
delete from public.feature_flags where key = 'stats';
