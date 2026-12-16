-- 할 일 (홈 그날 칸의 [할 일]). 나만 봄: 친구 시간표·모임방 함수는 이 표를 읽지 않음
-- 반복: daily(매일) / weekdays(평일) / weekly(date의 요일마다). skips = 이날만 지운 날
create table if not exists public.todos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 40),
  date date not null,
  category_id uuid references public.categories on delete set null,
  memo text check (memo is null or char_length(memo) <= 200),
  repeat text check (repeat in ('daily', 'weekdays', 'weekly')),
  repeat_until date,
  skips date[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists todos_user_id_idx on public.todos (user_id);
create index if not exists todos_category_id_idx on public.todos (category_id);
alter table public.todos enable row level security;
create policy "todos 내 것" on public.todos for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = (select auth.uid())))
  );

-- 끝낸 기록. 반복 할 일은 날마다 따로 체크해서 (할 일, 날짜)로 남김
create table if not exists public.todo_checks (
  todo_id uuid not null references public.todos on delete cascade,
  date date not null,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  done_at timestamptz not null default now(),
  primary key (todo_id, date)
);
create index if not exists todo_checks_user_id_idx on public.todo_checks (user_id);
alter table public.todo_checks enable row level security;
create policy "todo_checks 내 것" on public.todo_checks for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.todos t where t.id = todo_id and t.user_id = (select auth.uid()))
  );

grant select, insert, update, delete on public.todos to authenticated;
grant select, insert, update, delete on public.todo_checks to authenticated;
