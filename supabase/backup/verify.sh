#!/usr/bin/env bash
# 백업 파일을 풀고, 버려질 빈 Postgres에 복구해, 원본과 표마다 줄 수와 내용이 같은지 봄. 운영 DB에는 접속하지 않음.
# 사용: PASS=… PGHOST=… PGUSER=postgres bash supabase/backup/verify.sh <백업.dump.gpg> <before.txt> <after.txt>
# 앞뒤 기록과 비교하는 까닭: 백업하는 몇 초 사이에 누가 앱을 쓰면 그 표는 둘 중 하나와 같음.
# 복구한 곳에는 pg_net·pg_cron이 없어 알림이나 푸시가 밖으로 나갈 수 없음. 오류 원문은 사용자 내용이 섞일 수 있어 보이지 않음.
set -euo pipefail
GPG=${1:?백업 파일}; BEFORE=${2:?before}; AFTER=${3:?after}
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd); BIN=${PG_BIN:-/usr/lib/postgresql/17/bin}; DB=${VERIFY_DB:-moa_verify}
unset DB_URL DATABASE_URL PGSERVICE
case "${PGHOST:-}" in localhost | 127.0.0.1 | /tmp) ;; *) echo "::error::이 컴퓨터 안의 시험용 DB에만 복구함 (PGHOST)"; exit 1 ;; esac
T=$(mktemp -d); umask 077
P="$BIN/psql -XAtq -v ON_ERROR_STOP=1"
trap 'rm -rf "$T"; $P -d postgres -c "drop database if exists $DB with (force)" >/dev/null 2>&1 || true' EXIT
die() { echo "::error::$1"; exit 1; }

printf '%s' "${PASS:?암호}" | gpg --batch --pinentry-mode loopback --passphrase-fd 0 -d "$GPG" > "$T/moa.dump" 2> /dev/null || die "백업 파일을 풀지 못함. 암호가 다르거나 파일이 깨짐"
echo "ok   암호로 풀림"
"$BIN/pg_restore" -l "$T/moa.dump" > "$T/list" 2> /dev/null || die "풀었지만 백업 파일이 아님"
echo "ok   목록을 읽음: 내용이 든 표 $(grep -c ' TABLE DATA ' "$T/list")개, 함수 $(grep -c ' FUNCTION ' "$T/list")개, 보안 규칙 $(grep -c ' POLICY ' "$T/list")개"
for t in 'public profiles' 'public events' 'public rooms' 'public room_members' 'public availability' 'public record_plays' 'auth users' 'guest_private sessions' 'record_private batches'; do
  grep -q " TABLE DATA $t " "$T/list" || die "백업에 꼭 있어야 하는 표가 없음: $t"
done

# 백업에 들어 있지 않은 것(역할 · 확장 · 실시간 목록)만 먼저 만들고 통째로 복구
$P -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB template template0 encoding 'UTF8'" 2> /dev/null
for r in "anon nologin" "authenticated nologin" "service_role nologin bypassrls" "supabase_auth_admin nologin"; do $P -d postgres -c "create role $r" > /dev/null 2>&1 || true; done
$P -d "$DB" -c 'drop schema public; create schema extensions; create extension pgcrypto with schema extensions; create extension "uuid-ossp" with schema extensions; create publication supabase_realtime' > /dev/null
"$BIN/pg_restore" --no-owner --no-privileges --exit-on-error -d "$DB" "$T/moa.dump" > /dev/null 2> "$T/err" || die "복구하지 못함 (멈춘 곳: $(grep -oE 'TOC entry [0-9]+; [0-9]+ [0-9]+ [A-Z ]+' "$T/err" | head -1))"
rm "$T/moa.dump"
echo "ok   빈 DB에 구조와 내용을 모두 복구함"

$P -d "$DB" -f "$HERE/fingerprint.sql" > "$T/new"
[ "$(cut -d'|' -f1 "$T/new")" = "$(cut -d'|' -f1 "$BEFORE")" ] || die "복구한 표 목록이 원본과 다름"
bad=$({ grep -vxFf "$BEFORE" "$T/new" || true; } | { grep -vxFf "$AFTER" || true; } | cut -d'|' -f1 | paste -sd' ')
[ -z "$bad" ] || die "원본과 내용이 다른 표: $bad (백업하는 동안 쓰였을 수 있으니 한 번 더 실행)"
echo "ok   표 $(wc -l < "$T/new")개의 줄 수와 내용이 원본과 같음"
[ "$($P -d "$DB" -c "select count(*) from pg_constraint where not convalidated and contype = 'f'")" = 0 ] || die "이어지지 않은 표 관계가 있음"
echo "ok   표 사이의 관계가 모두 이어짐"
[ "$($P -d "$DB" -c "select count(*) from pg_extension where extname in ('pg_net', 'pg_cron', 'http')")" = 0 ] || die "밖으로 보낼 수 있는 확장이 있음"

# 아직 적용하지 않은 0048을 복구한 자료에 먼저 얹어 봄. 운영에 적용한 뒤에는 저절로 건너뜀
if [ "$($P -d "$DB" -c "select to_regclass('public.room_info') is null")" = t ]; then
  # 백업에는 접근 권한이 없으니 0048의 권한 부분도 돌도록 스키마만 열어 줌
  $P -d "$DB" -c "grant usage on schema public, auth to anon, authenticated, service_role" > /dev/null
  $P -d "$DB" -f "$ROOT/supabase/checks/0048_compare.sql" > "$T/c1"
  $P -1 -d "$DB" -f "$ROOT/supabase/migrations/0048_room_care.sql" > /dev/null 2>&1 || die "복구한 자료에 0048을 적용하지 못함. 운영에 적용하지 말 것"
  $P -d "$DB" -f "$ROOT/supabase/checks/0048_compare.sql" > "$T/c2"
  cmp -s "$T/c1" "$T/c2" || die "0048 적용 앞뒤로 달라진 표: $(diff "$T/c1" "$T/c2" | grep '^[<>]' | cut -c3- | cut -d'|' -f1 | sort -u | paste -sd' ')"
  echo "ok   복구한 자료에 0048을 적용해도 기존 표 $(wc -l < "$T/c1")개의 줄 수와 내용이 그대로임"
fi
echo "복구 검증 통과. 시험용 DB와 풀어 둔 파일은 지움"
