-- 일정 카테고리: 색은 일정마다 고르지 않고 카테고리에서 정함 (null 카테고리 = 회색 "기본")
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 10),
  color text check (color in ('red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink')),
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
create index if not exists categories_user_id_idx on public.categories (user_id);
alter table public.categories enable row level security;
create policy "categories 내 것" on public.categories for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.events add column if not exists category_id uuid references public.categories on delete set null;
create index if not exists events_category_id_idx on public.events (category_id);

-- events.color는 카테고리 색을 따라가는 복사본 (화면·친구 캘린더가 그대로 씀)
create or replace function public._event_color_from_category() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.category_id is null then
    return new; -- 카테고리 없음 = 보낸 색 그대로 (새 화면은 null을 보냄)
  else
    select c.color into new.color from categories c where c.id = new.category_id and c.user_id = new.user_id;
    if not found then
      new.category_id := null;
      new.color := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists events_category_color on public.events;
create trigger events_category_color before insert or update of category_id, color on public.events
  for each row when (new.kind = 'personal') execute function public._event_color_from_category();

create or replace function public._category_color_to_events() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    update events set category_id = null, color = null where category_id = old.id;
    return old;
  end if;
  if new.color is distinct from old.color then
    update events set color = new.color where category_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists categories_color_sync on public.categories;
create trigger categories_color_sync after update of color on public.categories
  for each row execute function public._category_color_to_events();
drop trigger if exists categories_delete_sync on public.categories;
create trigger categories_delete_sync before delete on public.categories
  for each row execute function public._category_color_to_events();

revoke execute on function public._event_color_from_category() from anon, authenticated, public;
revoke execute on function public._category_color_to_events() from anon, authenticated, public;

-- 지금까지 일정에 고른 색은 색 이름 카테고리로 옮김 ("빨강" 등, 이름은 나중에 바꿀 수 있음)
insert into public.categories (user_id, name, color, position)
select distinct e.user_id,
  case e.color when 'red' then '빨강' when 'orange' then '주황' when 'yellow' then '노랑' when 'green' then '초록'
    when 'blue' then '파랑' when 'purple' then '보라' else '분홍' end,
  e.color,
  array_position(array['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'], e.color)
from public.events e
where e.color is not null and e.kind = 'personal'
on conflict (user_id, name) do nothing;

update public.events e set category_id = c.id
from public.categories c
where e.category_id is null and e.color is not null and e.kind = 'personal' and c.user_id = e.user_id and c.color = e.color;

-- 로그인한 사용자가 쓸 수 있게 (행은 위 보안 규칙으로 내 것만)
grant select, insert, update, delete on public.categories to authenticated;
