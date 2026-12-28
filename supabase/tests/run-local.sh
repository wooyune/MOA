#!/usr/bin/env bash
# 로컬 Postgres 16에 0001부터 차례로 적용하고 DB 점검을 돌립니다. 운영 DB에는 접속하지 않습니다.
# 사용: bash supabase/tests/run-local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}; DATA=${PG_DATA:-/tmp/pgmoa}; export PGHOST=/tmp PGPORT=${PGPORT:-5499}
if [ ! -d "$DATA" ]; then
  mkdir "$DATA"; chown postgres "$DATA"
  su postgres -c "$BIN/initdb -D $DATA -E UTF8 --locale=C.UTF-8 >/dev/null"
fi
pg_isready -q || su postgres -c "$BIN/pg_ctl -D $DATA -o '-p $PGPORT -k /tmp -c fsync=off' -l $DATA/log -w start >/dev/null"
P="psql -U postgres -v ON_ERROR_STOP=1 -q -X"
for role in "anon nologin" "authenticated nologin" "service_role nologin bypassrls" "supabase_auth_admin nologin"; do $P -d postgres -c "create role $role" 2>/dev/null || true; done
fresh() { # $1 = DB 이름, $2 = 이 번호부터는 적용하지 않음
  $P -d postgres -c "set client_min_messages=error" -c "drop database if exists $1 with (force)" -c "create database $1 template template0"
  grep -v '^create role anon' supabase/tests/stub.sql | sed "s/alter database postgres/alter database $1/" | PGOPTIONS="-c client_min_messages=error" $P -d "$1" -f - >/dev/null
  for f in supabase/migrations/*.sql; do
    [[ "$(basename "$f")" < "$2" ]] || break
    sed -E 's/^create extension.*(pg_cron|pg_net).*$//' "$f" | PGOPTIONS="-c client_min_messages=error" $P -d "$1" -f - >/dev/null || { echo "실패: $f"; exit 1; }
  done
}
fresh moa_all 9999 & a=$!; fresh moa_before 0037 & b=$!; wait $a; wait $b; echo "마이그레이션 전체 적용 ok"
pids=()
for t in avail_days period_events room_redesign routine_active room_care; do
  $P -d postgres -c "set client_min_messages=error" -c "drop database if exists moa_$t with (force)" -c "create database moa_$t template moa_before"
  (MOA_TEST_DB=moa_$t JITI_ALIAS="{\"@\":\"$PWD\"}" NEXT_PUBLIC_SUPABASE_URL=http://localhost NEXT_PUBLIC_SUPABASE_ANON_KEY=x node --import ./node_modules/jiti/lib/jiti-register.mjs --test --test-reporter=spec "supabase/tests/$t.test.ts" | grep -vE '^\s+at |^ℹ (suites|cancelled|skipped|todo|duration)' >/tmp/moa-$t.log; exit ${PIPESTATUS[0]}) & pids+=($!)
done
# .sql 점검은 저마다 복사한 DB에서 동시에 돌림
ok=0; sqls=(); sqlpids=()
for f in supabase/tests/*.sql; do
  t=$(basename "$f" .sql); [ "$t" = stub ] && continue
  $P -d postgres -c "set client_min_messages=error" -c "drop database if exists moa_sql_$t with (force)" -c "create database moa_sql_$t template moa_all"
  PGOPTIONS="-c client_min_messages=error" $P -d "moa_sql_$t" -f "$f" >/dev/null 2>"/tmp/moa-sql-$t.log" & sqlpids+=($!); sqls+=("$t")
done
for i in "${!sqls[@]}"; do
  t=${sqls[$i]}
  if wait "${sqlpids[$i]}"; then echo "ok   supabase/tests/$t.sql"; else echo "실패 supabase/tests/$t.sql"; head -3 "/tmp/moa-sql-$t.log"; ok=1; fi
  $P -d postgres -c "drop database moa_sql_$t with (force)"
done
for p in "${pids[@]}"; do wait "$p" || ok=1; done; cat /tmp/moa-{avail_days,period_events,room_redesign,routine_active,room_care}.log; exit $ok
