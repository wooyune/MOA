-- 바뀌는 동안 남겨 둔 옛날 RPC 정리 (앱은 새 인자 버전만 씀)
drop function if exists public.phone_signup(text, text, text, text);
drop function if exists public.reset_password(text, text, text, text);
drop function if exists public.set_recovery_answer(text);
drop function if exists public.has_recovery_answer();
drop function if exists public.create_room(text, text, int, date, date, int);
