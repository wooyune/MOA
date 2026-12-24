#!/usr/bin/env bash
# 백업 → 복구 연습. 가짜 데이터를 넣은 일회용 로컬 DB만 씁니다. 운영 DB·운영 백업에는 닿지 않습니다.
# 사용: bash supabase/tests/run-local.sh && bash supabase/tests/restore-drill.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
unset DATABASE_URL PGSERVICE PGHOSTADDR PGPASSWORD PGOPTIONS
export PGHOST=/tmp PGPORT=${PGPORT:-5499} PGUSER=postgres
WF=.github/workflows/db-keepalive-backup.yml
T=$(mktemp -d); trap 'gpgconf --kill gpg-agent 2>/dev/null; rm -rf "$T"' EXIT
P="psql -v ON_ERROR_STOP=1 -qAtX"
$P -d moa_all -c 'select 1' >/dev/null 2>&1 || { echo "먼저 bash supabase/tests/run-local.sh 를 돌려 주세요 (moa_all 없음)"; exit 1; }
make() { PGOPTIONS="-c client_min_messages=error" $P -d postgres -c "drop database if exists $1 with (force)" -c "create database $1 template $2"; }

# 앱 표 전체의 건수 + 내용 해시
# 푸시를 보내는 곳·받는 기기는 일부러 복구하지 않으니(아래 LOCK) 비교에서 뺌
LOCK='public (app_config|push_subscriptions)'
tables() { $P -d "$1" -c "select format('%I.%I', schemaname, tablename) from pg_tables where schemaname in ('public','auth','guest_private','record_private') and tablename not in ('app_config','push_subscriptions') order by 1"; }
snap() { local db=$1 sql="" t; for t in $(cat "$T/tables"); do sql+="select '$t', count(*), md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from $t x;"; done; $P -d "$db" -c "$sql"; }
# 표 해시만으로는 안 보이는, 화면에서 쓰는 관계와 값
FACTS="select '방 이름 → 방장', string_agg(r.name || '>' || p.nickname, ',' order by r.name) from rooms r join profiles p on p.id = r.host_id
union all select '확정 모임 시간·내 색', string_agg(e.title || ' ' || e.start_min || '~' || e.end_min || ' ' || coalesce(c.color, '남색'), ',' order by e.user_id) from events e join room_members m on m.room_id = e.meeting_room_id and m.user_id = e.user_id left join categories c on c.id = m.category_id
union all select '자정 넘김·기간 일정', string_agg(title || ' ' || start_min || '~' || end_min || ' ' || coalesce(period_end_min, 0) || ' ' || color, ',' order by title) from events where title in ('밤 일정', '여행')
union all select '방에서 고친 응답', string_agg(state || ' ' || pinned || ' ' || (date - kst_today()), ',' order by date) from response_days where pinned
union all select '게스트 응답', string_agg(nickname || ' ' || slots::text, ',') from room_guests
union all select '온·오프라인 평소 시간', routine::text || routine_offline::text from user_settings where routine_offline is not null
union all select '기록 → 원본 일정', string_agg(w.title || ' ' || w.rating || ' ' || p.review || ' ' || (e.id is not null), ',') from record_plays p join record_works w on w.id = p.work_id left join events e on p.source_key like 'e:' || e.series_id || ':%'"

make moa_drill_src moa_all & make moa_drill_new moa_all & wait
PGOPTIONS="-c client_min_messages=error" $P -d moa_drill_src -f supabase/tests/restore-drill/seed.sql >/dev/null
# 운영처럼 푸시 주소·비밀값·기기가 들어 있는 상태. 모두 가짜이고, 보내기 함수도 바깥으로 나가지 않고 세기만 함
$P -d moa_drill_src >/dev/null <<'SQL'
insert into app_config values ('push_url', 'https://production.invalid/api/push'), ('push_secret', 'drill-fake-secret');
insert into push_subscriptions (endpoint, user_id, p256dh, auth) select 'https://device.invalid/1', id, 'fake', 'fake' from profiles limit 1;
SQL
tables moa_drill_src > "$T/tables"; snap moa_drill_src > "$T/src"; $P -d moa_drill_src -c "$FACTS" > "$T/src.facts"
echo "가짜 원본: 표 $(wc -l < "$T/tables")개, 줄 $(awk -F'|' '{n+=$2} END{print n}' "$T/src")개"

# 워크플로에 적힌 범위 그대로 내보냄
SCOPE=$(grep -oE '(-n [a-z_]+ ?)+' "$WF" | tail -1); echo "워크플로 범위: $SCOPE"
dump() { pg_dump -d moa_drill_src -Fc --no-owner --no-privileges $1 -f "$2"; }
dump "$SCOPE" "$T/now.dump"; dump "-n public -n auth -n guest_private -n record_private" "$T/all.dump"
# 암호화까지 워크플로와 같은 방식으로 왕복
export GNUPGHOME="$T/gpg"; mkdir -m 700 "$GNUPGHOME"
gpg --batch --yes --pinentry-mode loopback --passphrase drill --symmetric --cipher-algo AES256 -o "$T/now.gpg" "$T/now.dump" 2>/dev/null
gpg --batch --yes --pinentry-mode loopback --passphrase drill -d "$T/now.gpg" 2>/dev/null | cmp - "$T/now.dump" && echo "ok   암호화 → 해독이 원본과 같음"

# 새 프로젝트 = 마이그레이션을 모두 적용한 빈 DB. 데이터만 넣고, 넣는 동안 트리거(알림·복사)는 끔
restore() { # $1 = 백업, $2 = DB
  $P -d "$2" -c "set client_min_messages=error; truncate $(paste -sd, "$T/tables") cascade"
  pg_restore -l "$1" | grep -vE "TABLE DATA $LOCK " > "$1.list"
  PGOPTIONS="-c session_replication_role=replica" pg_restore --data-only --no-owner --exit-on-error -L "$1.list" -d "$2" "$1"
}
make moa_drill_now moa_drill_new; make moa_drill_all moa_drill_new
restore "$T/now.dump" moa_drill_now & a=$!; restore "$T/all.dump" moa_drill_all & b=$!; wait $a; wait $b

bad=0
check() { # $1 = DB, $2 = 이름
  snap "$1" > "$T/$1"; $P -d "$1" -c "$FACTS" > "$T/$1.facts"
  echo "== $2"
  if diff "$T/src" "$T/$1" > "$T/diff"; then echo "ok   모든 표의 건수와 내용이 같음"; else echo "다름 $(grep '^<' "$T/diff" | cut -d'|' -f1 | cut -c3- | paste -sd' ')"; fi
  if diff "$T/src.facts" "$T/$1.facts" >/dev/null; then echo "ok   관계·시간·색·응답 값 $(wc -l < "$T/src.facts")가지가 같음"; else echo "실패 관계·값이 다름"; bad=1; fi
}
check moa_drill_now "지금 워크플로 범위"
missing=$(grep '^<' "$T/diff" | cut -d'|' -f1 | cut -c3- || true)
[ -z "$(grep -vE '^(guest_private|record_private)\.' <<<"$missing" | tr -d '[:space:]')" ] || { echo "실패 알려진 제외 말고도 빠진 표가 있음"; bad=1; }
check moa_drill_all "guest_private·record_private까지 넣었을 때"
[ ! -s "$T/diff" ] || bad=1

# 복구한 DB가 실제로 움직이는지: 권한, 외래 키, 번호, 새로 저장
$P -d moa_drill_all >/dev/null <<'SQL' && echo "ok   복구 뒤 권한 유지 · 새 일정 저장 · 남의 일정은 안 보임" || bad=1
begin;
set local role authenticated; set local request.jwt.claims = '{"sub":"f0000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$ begin
  if exists (select from events where user_id <> auth.uid()) then raise exception 'leak'; end if;
  insert into events (user_id, title, date, start_min, end_min) values (auth.uid(), '복구 뒤 일정', kst_today(), 600, 660);
  begin perform 1 from room_guests; perform 1 from guest_private.sessions; raise exception 'guest secret open'; exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into availability (room_id, user_id, date, start_min, end_min) select id, host_id, range_start + 15, 0, 30 from rooms limit 1; -- 번호(sequence)가 이어지는지
rollback;
SQL
# 복구한 DB에서 알림이 생겨도 밖으로 나가지 않는지. 원본에서는 나가는 것을 먼저 보여 비교가 헛돌지 않게 함
sent() { $P -d "$1" <<'SQL' | tail -1
set client_min_messages = error;
create table net.sent (url text);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into net.sent values (url) returning 1::bigint $$;
insert into notifications (user_id, type) select id, 'room_news' from profiles limit 1;
select (select count(*) from net.sent) || '/' || (select count(*) from app_config where key in ('push_url', 'push_secret')) || '/' || (select count(*) from push_subscriptions);
SQL
}
[ "$(sent moa_drill_src)" = 1/2/1 ] && [ "$(sent moa_drill_now)" = 0/0/0 ] && [ "$(sent moa_drill_all)" = 0/0/0 ] && echo "ok   푸시 주소·비밀값·기기는 복구되지 않고, 새 알림이 생겨도 발송 0건 (원본은 1건)" || { echo "실패 복구한 DB에서 푸시가 나갈 수 있음"; bad=1; }
for d in src new now all; do $P -d postgres -c "drop database if exists moa_drill_$d with (force)"; done
[ $bad = 0 ] && echo "복구 연습 통과 (로컬 가짜 데이터. 운영 백업을 확인한 것이 아님)" || { echo "복구 연습 실패"; exit 1; }
