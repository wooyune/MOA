-- 실DB에 적용돼 있던 것을 파일로 옮김: run_jobs의 2주 알림을 submitted_at(등록) 기준으로
create or replace function public.run_jobs() returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  m record;
  starts timestamptz;
begin
  for r in select * from rooms where confirmed_date is not null and ended_at is null and reminded_at is null loop
    starts := (r.confirmed_date::timestamp + make_interval(mins => r.confirmed_start)) at time zone 'Asia/Seoul';
    if now() >= starts - interval '30 minutes' and now() < starts then
      for m in select user_id from room_members where room_id = r.id loop
        perform notify(m.user_id, 'reminder', r.id, null, jsonb_build_object('date', r.confirmed_date, 'start', r.confirmed_start));
      end loop;
      update rooms set reminded_at = now() where id = r.id;
    end if;
  end loop;

  for r in select * from rooms where confirmed_date is null and ended_at is null and deadline_notified_at is null and created_at < now() - interval '14 days' loop
    for m in select user_id from room_members where room_id = r.id and submitted_at is null and user_id <> r.host_id loop
      perform notify(m.user_id, 'deadline_member', r.id, null);
    end loop;
    if not r.kept then
      perform notify(r.host_id, 'deadline_host', r.id, null, jsonb_build_object(
        'pending', (select coalesce(jsonb_agg(display_name(user_id)), '[]'::jsonb) from room_members where room_id = r.id and submitted_at is null)));
    end if;
    update rooms set deadline_notified_at = now() where id = r.id;
  end loop;

  update rooms set ended_at = now()
  where confirmed_date is not null and ended_at is null
    and ((confirmed_date::timestamp + make_interval(mins => confirmed_start + playtime_min)) at time zone 'Asia/Seoul') + interval '1 day' < now();

  delete from notifications where read_at is not null and read_at < now() - interval '30 days';
end $$;
