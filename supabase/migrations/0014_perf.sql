-- 사람이 많아져도 느려지지 않게: 보안 규칙의 auth.uid()를 한 번만 계산하고, 연결 키에 인덱스를 붙임

alter policy "availability 내 것 지우기" on public.availability using (user_id = (select auth.uid()));
alter policy "availability 내 것 수정" on public.availability using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "availability 내 것 넣기" on public.availability with check (user_id = (select auth.uid()) and is_member(room_id));
alter policy "blocks 내 차단 읽기" on public.blocks using (blocker = (select auth.uid()));
alter policy "day_offs 내 것" on public.day_offs using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "events 내 것" on public.events using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "friendships 내 관계 읽기" on public.friendships using (requester = (select auth.uid()) or addressee = (select auth.uid()));
alter policy "notifications 내 것 읽기" on public.notifications using (user_id = (select auth.uid()));
alter policy "notifications 내 것 수정" on public.notifications using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "notifications 내 것 지우기" on public.notifications using (user_id = (select auth.uid()));
alter policy "profiles 내 것 수정" on public.profiles using (id = (select auth.uid())) with check (id = (select auth.uid()));
alter policy "push 내 것" on public.push_subscriptions using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "members 내 줄 수정" on public.room_members using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "settings 내 것" on public.user_settings using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create index if not exists availability_user_id_idx on public.availability (user_id);
create index if not exists blocks_blocked_idx on public.blocks (blocked);
create index if not exists change_requests_room_id_idx on public.change_requests (room_id);
create index if not exists change_requests_user_id_idx on public.change_requests (user_id);
create index if not exists events_scope_room_id_idx on public.events (scope_room_id);
create index if not exists friendships_addressee_idx on public.friendships (addressee);
create index if not exists friendships_requester_idx on public.friendships (requester);
create index if not exists notifications_actor_id_idx on public.notifications (actor_id);
create index if not exists notifications_room_id_idx on public.notifications (room_id);
create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions (user_id);
create index if not exists room_bans_user_id_idx on public.room_bans (user_id);
create index if not exists rooms_host_id_idx on public.rooms (host_id);
