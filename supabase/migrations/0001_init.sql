-- MOA 초기 스키마
-- 시간은 "그 날짜 00:00부터 몇 분"으로 저장합니다(30분 단위). 끝(end_min)이 1440을 넘으면 다음날로 이어지는 시간입니다.
-- 날짜·시각은 한국 시간(Asia/Seoul) 기준입니다.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ───────────────────────── 사용자 ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nickname text check (nickname ~ '^[가-힣A-Za-z0-9]{2,10}$'),
  tag text check (tag ~ '^[0-9]{4}$'),
  avatar_url text,
  kakao_nickname text,
  created_at timestamptz not null default now(),
  unique (nickname, tag)
);

-- 나만 보는 설정 (루틴, 공개 범위, 알림, 약관 동의)
create table public.user_settings (
  user_id uuid primary key references public.profiles on delete cascade,
  routine jsonb, -- null = 아직 없음. [{ "days": [1,2,3,4,5], "start": 1260, "end": 1500 }]
  visibility text not null default 'busy' check (visibility in ('private', 'busy', 'title')),
  notify jsonb not null default '{}'::jsonb, -- { "confirm": false } 처럼 끈 것만
  terms_version int not null default 0,
  terms_agreed_at timestamptz,
  push_asked boolean not null default false,
  last_seen_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, kakao_nickname, avatar_url)
  values (
    new.id,
    coalesce(meta->>'nickname', meta->>'name', meta->>'preferred_username', meta->>'user_name'),
    coalesce(meta->>'avatar_url', meta->>'picture')
  );
  insert into public.user_settings (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ───────────────────────── 모임방 ─────────────────────────
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 20),
  game text not null check (char_length(game) between 1 and 20),
  playtime_min int not null check (playtime_min between 30 and 720 and playtime_min % 30 = 0),
  range_start date not null,
  range_end date not null check (range_end >= range_start),
  min_members int check (min_members between 2 and 5),
  host_id uuid references public.profiles on delete set null,
  invite_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  created_at timestamptz not null default now(),
  kept boolean not null default false,
  deadline_notified_at timestamptz,
  confirmed_date date,
  confirmed_start int,
  confirmed_at timestamptz,
  reminded_at timestamptz,
  ended_at timestamptz
);

create table public.room_members (
  room_id uuid not null references public.rooms on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  submitted_at timestamptz,
  prefilled boolean not null default false,
  via_link boolean not null default false,
  confirm_seen_at timestamptz,
  join_prompt boolean not null default false, -- 링크로 들어와 "일정을 등록할까요?"를 아직 안 봄
  reminded_at timestamptz,
  primary key (room_id, user_id)
);
create index on public.room_members (user_id);

create table public.room_bans (
  room_id uuid not null references public.rooms on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  primary key (room_id, user_id)
);

-- 지워진 방의 초대 코드 ("없어진 모임방이에요"를 보여주려고)
create table public.deleted_rooms (
  invite_code text primary key,
  deleted_at timestamptz not null default now()
);

create table public.availability (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  date date not null,
  start_min int not null check (start_min between 0 and 1410),
  end_min int not null check (end_min > start_min and end_min <= 2880)
);
create index on public.availability (room_id, user_id);

create table public.change_requests (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  reason text check (char_length(reason) <= 60),
  status text not null default 'pending' check (status in ('pending', 'kept', 'renegotiated')),
  created_at timestamptz not null default now()
);

-- ───────────────────────── 개인 일정 ─────────────────────────
create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null default 'personal' check (kind in ('personal', 'meeting')),
  title text not null check (char_length(title) between 1 and 40),
  date date not null,
  start_min int not null check (start_min between 0 and 1410),
  end_min int not null check (end_min > start_min and end_min <= 2880),
  repeat_days int[], -- 0=일 … 6=토. null이면 반복 안 함
  repeat_until date,
  exceptions date[] not null default '{}',
  scope_room_id uuid references public.rooms on delete cascade, -- "이 모임에서만" 일정
  meeting_room_id uuid references public.rooms on delete set null, -- 확정된 모임
  meeting jsonb, -- 확정 당시 모임 정보 { name, game, playtime, members: [{name}] }
  created_at timestamptz not null default now()
);
create index on public.events (user_id);
create index on public.events (meeting_room_id);

create table public.day_offs (
  user_id uuid not null references public.profiles on delete cascade,
  date date not null,
  primary key (user_id, date)
);

-- ───────────────────────── 친구 ─────────────────────────
create table public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null references public.profiles on delete cascade,
  addressee uuid not null references public.profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
create unique index friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));

create table public.blocks (
  blocker uuid not null references public.profiles on delete cascade,
  blocked uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);

-- ───────────────────────── 알림 ─────────────────────────
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  type text not null,
  room_id uuid references public.rooms on delete set null,
  actor_id uuid references public.profiles on delete set null,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  result text,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- 서버 설정 (웹 푸시 보낼 주소 등). 아무도 읽지 못하고 security definer 함수만 씀
create table public.app_config (
  key text primary key,
  value text not null
);

-- ───────────────────────── 도우미 ─────────────────────────
create or replace function public.is_member(p_room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from room_members where room_id = p_room and user_id = auth.uid());
$$;

create or replace function public.is_friend(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships
    where status = 'accepted'
      and ((requester = auth.uid() and addressee = p_user) or (addressee = auth.uid() and requester = p_user))
  );
$$;

create or replace function public.display_name(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nickname, kakao_nickname, '알 수 없음') from profiles where id = p_user;
$$;

create or replace function public.kst_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Seoul')::date $$;

-- 알림 넣기 (모든 함수가 씀)
create or replace function public.notify(p_user uuid, p_type text, p_room uuid, p_actor uuid, p_data jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, type, room_id, actor_id, data)
  values (p_user, p_type, p_room, p_actor,
    coalesce(p_data, '{}'::jsonb)
      || case when p_room is not null then jsonb_build_object('room_id', p_room, 'room_name', (select name from rooms where id = p_room)) else '{}'::jsonb end
      || case when p_actor is not null then jsonb_build_object('actor_name', display_name(p_actor)) else '{}'::jsonb end);
end $$;

-- ───────────────────────── RLS ─────────────────────────
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_bans enable row level security;
alter table public.deleted_rooms enable row level security;
alter table public.availability enable row level security;
alter table public.change_requests enable row level security;
alter table public.events enable row level security;
alter table public.day_offs enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.app_config enable row level security;

create policy "profiles 읽기" on public.profiles for select to authenticated using (true);
create policy "profiles 내 것 수정" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "settings 내 것" on public.user_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "rooms 멤버 읽기" on public.rooms for select to authenticated using (public.is_member(id));

create policy "members 같은 방 읽기" on public.room_members for select to authenticated using (public.is_member(room_id));
create policy "members 내 줄 수정" on public.room_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "availability 같은 방 읽기" on public.availability for select to authenticated using (public.is_member(room_id));
create policy "availability 내 것 넣기" on public.availability for insert to authenticated with check (user_id = auth.uid() and public.is_member(room_id));
create policy "availability 내 것 수정" on public.availability for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "availability 내 것 지우기" on public.availability for delete to authenticated using (user_id = auth.uid());

create policy "change_requests 같은 방 읽기" on public.change_requests for select to authenticated using (public.is_member(room_id));

create policy "events 내 것" on public.events for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "day_offs 내 것" on public.day_offs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "friendships 내 관계 읽기" on public.friendships for select to authenticated using (requester = auth.uid() or addressee = auth.uid());
create policy "blocks 내 차단 읽기" on public.blocks for select to authenticated using (blocker = auth.uid());

create policy "notifications 내 것 읽기" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "notifications 내 것 수정" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications 내 것 지우기" on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy "push 내 것" on public.push_subscriptions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 실시간: 알림과 방 상태
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.room_members;
alter publication supabase_realtime add table public.availability;
alter publication supabase_realtime add table public.rooms;
alter publication supabase_realtime add table public.friendships;
