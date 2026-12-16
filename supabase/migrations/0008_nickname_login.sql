-- 로그인 = 닉네임(태그 제외) + 비밀번호. 가입 = 휴대폰 번호 + 닉네임 + 비밀번호 + 본인확인 답.
-- 닉네임은 대소문자 무시하고 겹칠 수 없습니다. 태그는 친구 찾기용으로 그대로 둡니다.
-- 내부 로그인 이메일은 "u<uid>@user.moa.test" (번호가 드러나지 않게), 번호는 auth.users.phone 에 둡니다.
create unique index if not exists profiles_nickname_lower on public.profiles (lower(nickname));

-- 예전 번호 이메일 계정 옮기기
update auth.users set phone = split_part(email, '@', 1), email = 'u' || id || '@user.moa.test'
where email like '%@phone.moa.test';
update auth.identities i set identity_data = i.identity_data || jsonb_build_object('email', u.email)
from auth.users u where i.user_id = u.id and u.email like 'u%@user.moa.test';

create or replace function public.nickname_available(p_nick text)
returns boolean language sql security definer set search_path = public stable
as $$ select not exists (select 1 from profiles where lower(nickname) = lower(p_nick) and id is distinct from auth.uid()) $$;

drop function if exists public.phone_signup(text, text, text);
create or replace function public.phone_signup(p_phone text, p_nick text, p_password text, p_answer text)
returns text
language plpgsql security definer
set search_path = public, auth, extensions
as $$
declare uid uuid := gen_random_uuid(); em text;
begin
  if p_phone !~ '^01[016789][0-9]{7,8}$' then return 'invalid_phone'; end if;
  if p_nick !~ '^[가-힣A-Za-z0-9]{2,10}$' then return 'invalid_nick'; end if;
  if length(p_password) < 8 or length(p_password) > 72 then return 'invalid_password'; end if;
  if length(_norm_answer(p_answer)) < 1 or length(p_answer) > 40 then return 'invalid_answer'; end if;
  if exists (select 1 from auth.users where phone = p_phone) then return 'taken'; end if;
  if exists (select 1 from profiles where lower(nickname) = lower(p_nick)) then return 'nick_taken'; end if;
  em := 'u' || uid || '@user.moa.test';
  insert into auth.users (instance_id, id, aud, role, email, phone, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, p_phone, crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"phone","providers":["email"]}', '{}'::jsonb, now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  update profiles set nickname = p_nick where id = uid;
  insert into account_recovery (user_id, answer_hash) values (uid, crypt(_norm_answer(p_answer), gen_salt('bf')));
  return 'ok';
exception when unique_violation then
  return 'nick_taken';
end $$;

-- 닉네임 → 로그인용 내부 이메일 (없으면 null)
create or replace function public.login_email(p_nick text)
returns text language sql security definer set search_path = public, auth stable
as $$ select u.email from profiles p join auth.users u on u.id = p.id where lower(p.nickname) = lower(p_nick) limit 1 $$;

drop function if exists public.reset_password(text, text, text);
create or replace function public.reset_password(p_nick text, p_phone text, p_answer text, p_new text)
returns text
language plpgsql security definer
set search_path = public, auth, extensions
as $$
declare uid uuid; r account_recovery;
begin
  if length(p_new) < 8 or length(p_new) > 72 then return 'invalid_password'; end if;
  select u.id into uid from profiles p join auth.users u on u.id = p.id
  where lower(p.nickname) = lower(p_nick) and u.phone = p_phone;
  if uid is null then return 'no_account'; end if;
  select * into r from account_recovery where user_id = uid for update;
  if not found then return 'no_question'; end if;
  if r.locked_until is not null and r.locked_until > now() then return 'locked'; end if;
  if r.answer_hash <> crypt(_norm_answer(p_answer), r.answer_hash) then
    update account_recovery set fails = case when fails + 1 >= 5 then 0 else fails + 1 end,
      locked_until = case when fails + 1 >= 5 then now() + interval '1 hour' else locked_until end
    where user_id = uid;
    return 'wrong';
  end if;
  update account_recovery set fails = 0, locked_until = null where user_id = uid;
  update auth.users set encrypted_password = crypt(p_new, gen_salt('bf')), updated_at = now() where id = uid;
  return 'ok';
end $$;

-- 닉네임은 누구와도 겹치면 안 됨 → nick_taken, 닉네임#태그 겹침 → taken
create or replace function public.set_profile(p_nick text, p_tag text)
returns text language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from profiles where lower(nickname) = lower(p_nick) and id <> auth.uid()) then return 'nick_taken'; end if;
  if exists (select 1 from profiles where nickname = p_nick and tag = p_tag and id <> auth.uid()) then return 'taken'; end if;
  update profiles set nickname = p_nick, tag = p_tag where id = auth.uid();
  return 'ok';
exception when unique_violation then
  return 'nick_taken';
end $$;

revoke all on function public.nickname_available(text), public.phone_signup(text, text, text, text),
  public.login_email(text), public.reset_password(text, text, text, text) from public;
grant execute on function public.nickname_available(text), public.phone_signup(text, text, text, text),
  public.login_email(text), public.reset_password(text, text, text, text) to anon, authenticated;
