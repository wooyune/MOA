-- 본인확인 질문 ("처음 해 본 게임 이름은?") 과 비밀번호 재설정.
-- 답은 공백 빼고 소문자로 바꾼 뒤 bcrypt로 저장합니다. 클라이언트는 이 표를 읽을 수 없습니다.
create table if not exists public.account_recovery (
  user_id uuid primary key references auth.users on delete cascade,
  answer_hash text not null,
  fails int not null default 0,
  locked_until timestamptz
);
alter table public.account_recovery enable row level security;
revoke all on public.account_recovery from anon, authenticated;

create or replace function public._norm_answer(p text) returns text
language sql immutable set search_path = public as $$ select lower(regexp_replace(coalesce(p, ''), '\s', '', 'g')) $$;

-- 가입: 답까지 받습니다
drop function if exists public.phone_signup(text, text);
create or replace function public.phone_signup(p_phone text, p_password text, p_answer text)
returns text
language plpgsql security definer
set search_path = public, auth, extensions
as $$
declare uid uuid := gen_random_uuid(); em text;
begin
  if p_phone !~ '^01[016789][0-9]{7,8}$' then return 'invalid_phone'; end if;
  if length(p_password) < 8 or length(p_password) > 72 then return 'invalid_password'; end if;
  if length(_norm_answer(p_answer)) < 1 or length(p_answer) > 40 then return 'invalid_answer'; end if;
  em := p_phone || '@phone.moa.test';
  if exists (select 1 from auth.users where email = em) then return 'taken'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"phone","providers":["email"]}', '{}'::jsonb, now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  insert into account_recovery (user_id, answer_hash) values (uid, crypt(_norm_answer(p_answer), gen_salt('bf')));
  return 'ok';
end $$;

-- 비밀번호 재설정: 번호 + 답이 맞으면 새 비밀번호로. 5번 틀리면 1시간 잠금.
-- 결과: ok | no_account | no_question | wrong | locked | invalid_password
create or replace function public.reset_password(p_phone text, p_answer text, p_new text)
returns text
language plpgsql security definer
set search_path = public, auth, extensions
as $$
declare uid uuid; r account_recovery;
begin
  if length(p_new) < 8 or length(p_new) > 72 then return 'invalid_password'; end if;
  select id into uid from auth.users where email = p_phone || '@phone.moa.test';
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

-- 로그인한 사람이 질문 답을 새로 정하거나 바꿈 (예전에 가입해 답이 없는 사람용)
create or replace function public.set_recovery_answer(p_answer text)
returns text
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  if auth.uid() is null then return 'unauthorized'; end if;
  if length(_norm_answer(p_answer)) < 1 or length(p_answer) > 40 then return 'invalid_answer'; end if;
  insert into account_recovery (user_id, answer_hash) values (auth.uid(), crypt(_norm_answer(p_answer), gen_salt('bf')))
  on conflict (user_id) do update set answer_hash = excluded.answer_hash, fails = 0, locked_until = null;
  return 'ok';
end $$;

create or replace function public.has_recovery_answer()
returns boolean language sql security definer set search_path = public stable
as $$ select exists (select 1 from account_recovery where user_id = auth.uid()) $$;

revoke all on function public.phone_signup(text, text, text), public.reset_password(text, text, text),
  public.set_recovery_answer(text), public.has_recovery_answer() from public;
grant execute on function public.phone_signup(text, text, text), public.reset_password(text, text, text) to anon, authenticated;
grant execute on function public.set_recovery_answer(text), public.has_recovery_answer() to authenticated;
