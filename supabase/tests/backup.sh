#!/usr/bin/env bash
# 백업 만들기 → 암호화 → 해독 → 복구 → 0048 미리 적용까지 로컬 가짜 자료로 연습하고, 잘못된 경우를 정말 잡아내는지 봄.
# 사용: bash supabase/tests/run-local.sh && bash supabase/tests/backup.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGHOST=/tmp PGPORT=${PGPORT:-5499} PGUSER=postgres PG_BIN=${PG_BIN:-/usr/lib/postgresql/16/bin} LOCAL_TEST=1
T=$(mktemp -d); export GNUPGHOME="$T/gpg"; mkdir -m 700 "$GNUPGHOME"
P="psql -XAtq -v ON_ERROR_STOP=1"; export PGOPTIONS="-c client_min_messages=error"; SRC=moa_backup_src
trap 'gpgconf --kill gpg-agent 2>/dev/null; rm -rf "$T"; $P -d postgres -c "drop database if exists $SRC with (force)" -c "drop database if exists moa_verify with (force)"' EXIT
URL="postgresql:///$SRC?host=$PGHOST&port=$PGPORT&user=postgres" KEY="연습용-암호-0123456789-abcdef"
bad=0; ok() { echo "ok   $1"; }; no() { echo "실패 $1"; bad=1; }
fails() { # $1 = 이름, $2 = 나와야 할 말, 나머지 = 명령
  local n=$1 w=$2; shift 2; if o=$("$@" 2>&1); then no "$n (통과해 버림)"; elif grep -q "$w" <<<"$o"; then ok "$n"; else no "$n: $o"; fi; }

# 운영처럼 0042까지만 적용한 DB
$P -d postgres -c "drop database if exists $SRC with (force)" -c "create database $SRC template moa_before"
for f in supabase/migrations/00{37,38,39,41,42}_*.sql; do $P -d $SRC -f "$f" >/dev/null; done
$P -1 -d $SRC -f supabase/tests/restore-drill/seed.sql >/dev/null
$P -d $SRC -c "set session_replication_role = replica; insert into record_work_series (user_id, series_id, work_id) select user_id, gen_random_uuid(), id from record_works limit 1"

# 비교 SQL: 0048 앞뒤가 같고, 예전부터 있던 칸이 바뀌면 알아차림
cmp0() { $P -d $SRC -f supabase/checks/0048_compare.sql; }
cmp0 > "$T/c0"
for q in "events:update events set series_id = gen_random_uuid() where id = (select id from events limit 1)" "record_work_series:update record_work_series set series_id = gen_random_uuid()" "rooms:update rooms set name = name || 'x'"; do
  t=${q%%:*}; d=$($P -d $SRC <<SQL | diff "$T/c0" - | grep '^>' | cut -c3- | cut -d'|' -f1 | paste -sd' ' || true
begin; set local session_replication_role = replica; ${q#*:}; \i supabase/checks/0048_compare.sql
rollback;
SQL
)
  [ "$d" = "$t" ] && ok "비교 SQL이 $t 의 바뀐 값을 알아차림" || no "비교 SQL이 $t 를 놓침 ($d)"
done

DB_URL=$URL PASS=$KEY bash supabase/backup/dump.sh "$T/out"; G=$(ls "$T"/out/*.gpg)
v() { env -u DB_URL PASS="$1" bash supabase/backup/verify.sh "$2" "$3" "$3"; }
v "$KEY" "$G" "$T/out/before.txt" | tee "$T/log"; grep -q '0048을 적용해도' "$T/log" || no "0048 미리 적용을 건너뜀"
fails "암호가 다르면 멈춤" "풀지 못함" v "다른-암호-0123456789-abcdef" "$G" "$T/out/before.txt"
head -c 3000 "$G" > "$T/cut.gpg"; fails "잘린 파일이면 멈춤" "풀지 못함" v "$KEY" "$T/cut.gpg" "$T/out/before.txt"
sed 's/^\(public.events|[0-9]*|\).*/\1x/' "$T/out/before.txt" > "$T/other"; fails "원본과 한 표라도 다르면 멈춤" "다른 표: public.events" v "$KEY" "$G" "$T/other"
fails "비밀값이 없으면 멈춤" "SUPABASE_DB_URL이 없어" env -u DB_URL bash supabase/backup/dump.sh "$T/x"
fails "짧은 암호는 받지 않음" "너무 짧음" env DB_URL="$URL" PASS=short bash supabase/backup/dump.sh "$T/x"
for u in "postgresql://postgres.abc:[YOUR-PASSWORD]@aws-1-x.pooler.supabase.com:5432/postgres" "postgresql://postgres.abc:se#cret@aws-1-x.pooler.supabase.com:5432/postgres" "postgresql://postgres:secret@db.abc.supabase.co:5432/postgres" "postgresql://postgres.abc:secret@aws-1-x.pooler.supabase.com:6543/postgres"; do
  o=$(env -u LOCAL_TEST DB_URL="$u" PASS="$KEY" bash supabase/backup/dump.sh "$T/x" 2>&1 || true)
  grep -q '::error::SUPABASE_DB_URL' <<<"$o" && ! grep -q 'cret' <<<"$o" && ok "잘못된 주소를 비밀번호 없이 알려 줌" || no "주소 확인: $o"
done
o=$(env DB_URL="postgresql://nobody:topsecret@127.0.0.1:1/x" PASS="$KEY" bash supabase/backup/dump.sh "$T/x" 2>&1 || true); grep -q '연결하지 못함' <<<"$o" && ! grep -q topsecret <<<"$o" && ok "연결 오류에도 비밀번호가 안 나옴" || no "$o"
fails "로컬이 아닌 곳에는 복구하지 않음" "시험용 DB에만" env PGHOST=aws-1-x.pooler.supabase.com PASS="$KEY" bash supabase/backup/verify.sh "$G" "$T/out/before.txt" "$T/out/before.txt"
[ $bad = 0 ] && echo "백업 연습 통과 (로컬 가짜 자료. 운영 백업을 확인한 것이 아님)"; exit $bad
