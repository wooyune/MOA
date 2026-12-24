#!/bin/bash
# 계정 전환·초대 링크·로그인/로그아웃·운영자 화면을 실제 브라우저로 확인. 가짜 서버만 쓰고 운영 DB에 접속하지 않음.
# 실행: bash tests/session-browser.sh [이름 일부]   (Playwright 크로미움 필요, 없으면 npx playwright install chromium)
# .next를 가짜 서버 주소로 다시 빌드하니, 끝난 뒤 진짜 주소로 보려면 npm run build를 다시 함. 이미 이 주소로 빌드했으면 SKIP_BUILD=1
set -e
cd "$(dirname "$0")/.."
export NEXT_PUBLIC_SUPABASE_URL=http://localhost:3990 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-only NEXT_PUBLIC_VAPID_PUBLIC_KEY=BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA SUPABASE_SERVICE_ROLE_KEY=local-only NEXT_TELEMETRY_DISABLED=1
[ -n "$SKIP_BUILD" ] || npx next build >/tmp/moa-session-build.log 2>&1 || { tail -30 /tmp/moa-session-build.log; exit 1; }
bad=0; for t in tests/*-browser.mjs; do echo "== $t"; node "$t" "$@" || bad=1; done; exit $bad
