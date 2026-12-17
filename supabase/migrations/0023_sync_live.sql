-- 실DB(아일랜드)에서 파일 없이 바뀌어 있던 것을 파일로 옮김 + 웹 푸시 권한 고치기.
-- 서울 프로젝트로 옮길 때 0001~0022만으로는 실DB와 똑같지 않아서 만듦.

-- 1) 실DB에서 직접 고쳐져 있던 함수 3개
create or replace function public._event_color_from_category()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.category_id is null then
    return new;
  else
    select c.color into new.color from categories c where c.id = new.category_id and c.user_id = new.user_id;
    if not found then
      new.category_id := null;
      new.color := null;
    end if;
  end if;
  return new;
end $function$;

create or replace function public._prefill_member(p_room uuid, p_user uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r rooms;
  rt jsonb;
  d date;
  s int;
  e int;
begin
  select * into r from rooms where id = p_room;
  if r.id is null then return; end if;
  if r.confirmed_date is null
     and not exists (select 1 from availability where room_id = p_room and user_id = p_user) then
    select routine into rt from user_settings where user_id = p_user;
    for d in select generate_series(greatest(r.range_start, kst_today()), r.range_end, interval '1 day')::date loop
      if rt is null or jsonb_typeof(rt) <> 'array' or jsonb_array_length(rt) = 0 then
        insert into availability (room_id, user_id, date, start_min, end_min) values (p_room, p_user, d, 0, 1440);
      else
        select min((x->>'start')::int), max((x->>'end')::int) into s, e
        from jsonb_array_elements(rt) x where x->'days' @> to_jsonb(extract(dow from d)::int);
        if s is not null then
          e := e + r.playtime_min;
          insert into availability (room_id, user_id, date, start_min, end_min) values (p_room, p_user, d, s, least(e, 1440));
          if e > 1440 then
            insert into availability (room_id, user_id, date, start_min, end_min) values (p_room, p_user, d + 1, 0, least(e - 1440, 1440));
          end if;
        end if;
      end if;
    end loop;
  end if;
  update room_members set prefilled = true, submitted_at = coalesce(submitted_at, now()), join_prompt = false
  where room_id = p_room and user_id = p_user;
end $function$;

create or replace function public.send_friend_request(p_user uuid)
 returns text
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  f friendships;
  fid bigint;
begin
  if p_user = auth.uid() then return 'self'; end if;
  select * into f from friendships where least(requester, addressee) = least(p_user, auth.uid()) and greatest(requester, addressee) = greatest(p_user, auth.uid());
  if f.id is not null then
    if f.status = 'accepted' then return 'friend'; end if;
    if f.requester = auth.uid() then return 'sent'; end if;
    update friendships set status = 'accepted' where id = f.id;
    update notifications set result = '수락했어요 · 이제 친구예요', read_at = coalesce(read_at, now())
    where user_id = auth.uid() and type = 'friend_request' and (data->>'friendship_id')::bigint = f.id;
    return 'accepted';
  end if;
  if exists (select 1 from blocks where blocker = p_user and blocked = auth.uid()) then return 'sent'; end if;
  delete from blocks where blocker = auth.uid() and blocked = p_user;
  insert into friendships (requester, addressee) values (auth.uid(), p_user) returning id into fid;
  perform notify(p_user, 'friend_request', null, auth.uid(), jsonb_build_object('friendship_id', fid));
  return 'sent';
end $function$;

-- 2) 권한: 새 Supabase 프로젝트는 anon·authenticated·service_role에 모든 걸 열어 두므로 실DB처럼 좁힘.
--    함수는 정해 둔 것만, 표는 로그인한 사람만(보안 규칙 RLS가 줄을 거름), 비로그인(anon)은 표를 못 읽음.
do $$
declare o record;
begin
  for o in
    select p.oid::regprocedure::text sig from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', o.sig);
  end loop;

  for o in
    select c.relname, c.relkind from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'S')
      and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
  loop
    if o.relkind = 'S' then
      execute format('revoke all on sequence public.%I from public, anon, authenticated, service_role', o.relname);
      execute format('grant select, usage on sequence public.%I to authenticated', o.relname);
    else
      execute format('revoke all on table public.%I from public, anon, authenticated, service_role', o.relname);
      if o.relname not in ('account_recovery', 'app_config') then
        execute format('grant select, insert, update, delete on table public.%I to authenticated', o.relname);
      end if;
    end if;
  end loop;
end $$;

-- 누구나(비로그인 포함): 함수 안에서 로그인 여부를 따로 확인하거나, 다른 함수가 부르는 것
grant execute on function public._norm_answer(text) to public;
grant execute on function public.kst_today() to public;
grant execute on function public.invite_preview(text) to public;
grant execute on function public.create_room(text, text, integer, date, date, integer, integer, integer, integer) to public;
grant execute on function public.register_room(uuid) to public;
-- 비로그인 화면(로그인·가입·비밀번호 찾기)
grant execute on function public.login_email(text) to anon, authenticated;
grant execute on function public.nickname_available(text) to anon, authenticated;
grant execute on function public.phone_signup(text, text, text, text, text) to anon, authenticated;
grant execute on function public.reset_password(text, text, text, text, text) to anon, authenticated;
-- 로그인한 사람
grant execute on function
  public.block_user(uuid), public.cancel_confirm(uuid), public.check_tag(text, text),
  public.confirm_room(uuid, date, integer), public.delete_room(uuid), public.display_name(uuid),
  public.find_user(text, text), public.free_tags(text, integer), public.friend_calendar(uuid),
  public.invite_friends(uuid, uuid[]), public.is_friend(uuid), public.is_member(uuid),
  public.join_by_code(text), public.keep_room(uuid), public.kick_member(uuid, uuid),
  public.leave_room(uuid), public.my_recovery_question(), public.register_room(uuid),
  public.remove_friendship(uuid), public.request_change(uuid, text), public.resolve_change(bigint, boolean),
  public.respond_friend(bigint, boolean), public.room_busy(uuid), public.send_friend_request(uuid),
  public.set_profile(text, text), public.set_recovery_answer(text, text), public.submit_availability(uuid, integer),
  public.transfer_host(uuid, uuid), public.unblock_user(uuid), public.withdraw(), public.withdraw_preview()
to authenticated;

-- 3) 웹 푸시 서버(/api/push, service_role 키)가 읽는 표. 실DB에는 이 권한이 없어서
--    알림을 못 읽고 늘 sent: 0으로 끝났음(푸시가 실제로는 안 갔음).
grant select on public.notifications, public.user_settings to service_role;
grant select, delete on public.push_subscriptions to service_role;

-- 4) 앞으로 만드는 표·함수·시퀀스도 기본으로는 열지 않음(실DB와 같게). 필요한 권한은 마이그레이션에서 직접 줌.
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke select, insert, update, delete on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
