-- 알림에는 작품명, 회차, 감상 내용이 들어가지 않는다.
create function record_private.notify_request() returns trigger
language plpgsql security definer set search_path='' as $$
declare b record_private.batches;
begin
  select * into b from record_private.batches where id=new.batch;
  if exists(select from public.user_settings where user_id=new.member and records_enabled) then
    perform public.notify(new.member,'record_request',null,b.owner_id,jsonb_build_object('kind',b.kind));
  end if;
  return new;
end $$;
revoke all on function record_private.notify_request() from public,anon,authenticated;
create trigger record_request_notification after insert on record_private.answers
 for each row execute function record_private.notify_request();
notify pgrst,'reload schema';
