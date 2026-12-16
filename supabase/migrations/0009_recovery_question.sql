-- 본인확인 질문을 고를 수 있게: 질문 문구를 사람마다 저장합니다.
-- 예전 인자 버전(phone_signup 4개, reset_password 4개, set_recovery_answer 1개)은 배포 전환 동안 남겨 둡니다. 새 코드는 새 버전만 부릅니다.
alter table public.account_recovery add column if not exists question text not null default '처음 해 본 게임 이름은?';

create or replace function public.phone_signup(p_phone text, p_nick text, p_password text, p_question text, p_answer text)
returns text
language plpgsql security definer
set search_path = public, auth, extensions
as $$
declare uid uuid := gen_random_uuid(); em text;
begin
  if p_phone !~ '^01[016789][0-9]{7,8}$' then return 'invalid_phone'; end if;
  if p_nick !~ '^[가-힣A-Za-z0-9]{2,10}$' then return 'invalid_nick'; end if;
  if length(p_password) < 8 or length(p_password) > 72 then return 'invalid_password'; end if;
  if length(coalesce(p_question, '')) < 2 or length(p_question) > 40 then return 'invalid_question'; end if;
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
  insert into account_recovery (user_id, question, answer_hash) values (uid, p_question, crypt(_norm_answer(p_answer), gen_salt('bf')));
  return 'ok';
exception when unique_violation then
  return 'nick_taken';
end $$;

-- 질문과 답이 둘 다 맞아야 합니다
create or replace function public.reset_password(p_nick text, p_phone text, p_question text, p_answer text, p_new text)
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
  if r.question <> p_question or r.answer_hash <> crypt(_norm_answer(p_answer), r.answer_hash) then
    update account_recovery set fails = case when fails + 1 >= 5 then 0 else fails + 1 end,
      locked_until = case when fails + 1 >= 5 then now() + interval '1 hour' else locked_until end
    where user_id = uid;
    return 'wrong';
  end if;
  update account_recovery set fails = 0, locked_until = null where user_id = uid;
  update auth.users set encrypted_password = crypt(p_new, gen_salt('bf')), updated_at = now() where id = uid;
  return 'ok';
end $$;

create or replace function public.set_recovery_answer(p_question text, p_answer text)
returns text
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  if auth.uid() is null then return 'unauthorized'; end if;
  if length(coalesce(p_question, '')) < 2 or length(p_question) > 40 then return 'invalid_question'; end if;
  if length(_norm_answer(p_answer)) < 1 or length(p_answer) > 40 then return 'invalid_answer'; end if;
  insert into account_recovery (user_id, question, answer_hash) values (auth.uid(), p_question, crypt(_norm_answer(p_answer), gen_salt('bf')))
  on conflict (user_id) do update set question = excluded.question, answer_hash = excluded.answer_hash, fails = 0, locked_until = null;
  return 'ok';
end $$;

-- 내 질문 문구 (없으면 null). has_recovery_answer 대신 씁니다
create or replace function public.my_recovery_question()
returns text language sql security definer set search_path = public stable
as $$ select question from account_recovery where user_id = auth.uid() $$;

revoke all on function public.phone_signup(text, text, text, text, text), public.reset_password(text, text, text, text, text),
  public.set_recovery_answer(text, text), public.my_recovery_question() from public;
grant execute on function public.phone_signup(text, text, text, text, text), public.reset_password(text, text, text, text, text) to anon, authenticated;
grant execute on function public.set_recovery_answer(text, text), public.my_recovery_question() to authenticated;
