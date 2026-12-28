#!/usr/bin/env bash
# 운영 DB를 읽기만 해서 암호화한 백업 파일을 만듦. Actions(.github/workflows/db-keepalive-backup.yml)가 부름.
# 사용: DB_URL=… PASS=… bash supabase/backup/dump.sh <결과 폴더>
# 로그가 누구에게나 보이는 저장소라, 접속 오류의 원문(주소·비밀번호 조각이 섞일 수 있음)은 내보내지 않고 까닭만 알림.
set -euo pipefail
OUT=${1:?결과 폴더}; HERE=$(cd "$(dirname "$0")" && pwd); BIN=${PG_BIN:-/usr/lib/postgresql/17/bin}
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; umask 077
die() { echo "::error::$1"; exit 1; }
[ -n "${DB_URL:-}" ] || die "SUPABASE_DB_URL이 없어 백업하지 못함 (docs/운영-백업복구.md 5장)"
[ -n "${PASS:-}" ] || die "BACKUP_PASSPHRASE가 없어 백업하지 못함 (docs/운영-백업복구.md 5장)"
[ ${#PASS} -ge 20 ] || die "BACKUP_PASSPHRASE가 너무 짧음. 20자 이상으로 다시 넣어 주세요 (파일이 공개된 곳에 올라감)"
if [ -z "${LOCAL_TEST:-}" ]; then
  case "$DB_URL" in *'['* | *']'*) die "SUPABASE_DB_URL에 [YOUR-PASSWORD] 자리가 남아 있거나 대괄호가 있음. 대괄호까지 지우고 비밀번호로 바꿔 주세요" ;; esac
  [[ "$DB_URL" =~ ^postgres(ql)?://[^:/@[:space:]]+:[^:/@?#[:space:]]+@[a-z0-9.-]+\.pooler\.supabase\.com:5432/postgres(\?[^[:space:]]*)?$ ]] ||
    die "SUPABASE_DB_URL의 모양이 다름. Connect > Session pooler(포트 5432) 주소인지, 비밀번호가 영문과 숫자로만 되어 있는지 확인해 주세요"
fi
why() { # $1 = 오류 파일
  if grep -qi 'password authentication\|SASL\|wrong password' "$1"; then die "DB 비밀번호가 맞지 않음. SUPABASE_DB_URL을 다시 넣어 주세요"
  elif grep -qi 'tenant or user not found\|ENOTFOUND' "$1"; then die "프로젝트를 찾지 못함. SUPABASE_DB_URL의 사용자 이름과 주소를 확인해 주세요"
  elif grep -qi 'version mismatch' "$1"; then die "pg_dump 버전이 서버보다 낮음"
  elif grep -qi 'permission denied\|row-level security' "$1"; then die "읽을 권한이 없는 표가 있음"
  elif grep -qi 'could not translate\|could not connect\|timeout\|refused' "$1"; then die "DB에 연결하지 못함. 잠시 뒤 다시 실행해 주세요"
  else die "알 수 없는 까닭으로 백업하지 못함 (원문은 비밀값이 섞일 수 있어 보이지 않음)"; fi
}
print() { "$BIN/psql" "$DB_URL" -XAtq -v ON_ERROR_STOP=1 -f "$HERE/fingerprint.sql" > "$1" 2> "$T/err" || why "$T/err"; }

mkdir -p "$OUT"; f="moa-$(date -u +%Y%m%d-%H%M).dump"
print "$OUT/before.txt"
"$BIN/pg_dump" "$DB_URL" -Fc --no-owner --no-privileges -n public -n auth -n guest_private -n record_private -f "$T/$f" 2> "$T/err" || why "$T/err"
print "$OUT/after.txt"
printf '%s' "$PASS" | gpg --batch --yes --pinentry-mode loopback --passphrase-fd 0 --symmetric --cipher-algo AES256 -o "$OUT/$f.gpg" "$T/$f" 2> /dev/null || die "암호화하지 못함"
echo "ok   암호화한 백업을 만듦: $f.gpg ($(du -h "$OUT/$f.gpg" | cut -f1))"
