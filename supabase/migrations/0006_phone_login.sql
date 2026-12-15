-- 전화번호 + 비밀번호 가입 (문자 인증 없음).
-- 전화번호는 내부 이메일 "<번호>@phone.moa.test" 로 바꿔 Supabase 이메일·비밀번호 로그인에 씁니다.
-- 가입은 이 함수가 auth.users 에 바로 넣으므로 Supabase 대시보드의 이메일 확인 설정과 상관없습니다.
create or replace function public.phone_signup(p_phone text, p_password text)
returns text
language plpgsql security definer
set search_path = public, auth, extensions
as $$
declare uid uuid := gen_random_uuid(); em text;
begin
  if p_phone !~ '^01[016789][0-9]{7,8}$' then return 'invalid_phone'; end if;
  if length(p_password) < 8 or length(p_password) > 72 then return 'invalid_password'; end if;
  em := p_phone || '@phone.moa.test';
  if exists (select 1 from auth.users where email = em) then return 'taken'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"phone","providers":["email"]}', '{}'::jsonb, now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  return 'ok';
end $$;

revoke all on function public.phone_signup(text, text) from public;
grant execute on function public.phone_signup(text, text) to anon, authenticated;
