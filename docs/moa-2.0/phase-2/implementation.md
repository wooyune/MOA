# Moa 2.0 2차 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 회원은 의견을 보내고 새 소식과 도움말을 보며, 서비스 운영자는 개인정보를 보지 않고 이용 추세와 의견을 관리한다.

**Architecture:** `/admin`은 별도 틀(route group)이고, 모든 읽기와 쓰기는 본인 토큰으로 부르는 `admin_*` DB 함수가 운영자 명단과 2단계 인증을 확인한 뒤 처리한다. 새 표는 `public`에 두되 아무에게도 권한을 주지 않는다. 통계는 DB 트리거와 하루 한 번의 방문 표시로 모으고, 밤마다 id 없는 합계로 바꾼다.

**Tech Stack:** Next.js 16.5.1, React 19.3, Tailwind 4, Supabase(Postgres, Auth TOTP, pg_cron). 새 패키지 없음. 차트는 SVG로 직접 그림.

**Spec:** [plan.md](./plan.md) · 시안 [prototype.html](./prototype.html)

## Global Constraints

- **운영 DB 적용, 운영 설정 변경, `main` 병합, 배포는 이 계획에 들어 있지 않다.** PR마다 멈추고 이누의 승인을 받는다. 0043부터는 [운영-백업복구.md](../../운영-백업복구.md) 5장 1~6번이 끝나기 전에 운영 DB에 적용하지 않는다.
- 운영 데이터를 삭제하거나 초기화하지 않는다. 마이그레이션은 더하기만 한다. 파일마다 `supabase/rollback/<번호>.sql`을 둔다.
- `main`에 합치면 바로 배포된다. 그래서 **화면은 DB 함수가 아직 없어도 지금처럼 동작해야 한다**(새 메뉴만 숨김).
- 모으지 않는 것: 일정 제목, 메모, 작품명, 방 이름, 닉네임, 초대 코드와 링크, 주소, IP, 인증정보, 화면별 클릭 기록.
- 과거에 수집하지 않은 값은 추정하지 않는다. "자료 없음"으로 보여 준다.
- 하단 탭은 바꾸지 않는다. 3차 이후 기능은 넣지 않는다. 0040은 비워 둔다.
- 새 함수는 모두 `security definer set search_path = ''`이고, 만든 직후 `revoke all ... from public, anon, authenticated, service_role`을 한 뒤 필요한 곳에만 `grant`한다. 새 표는 `enable row level security` + 같은 `revoke all`, 정책은 두지 않는다. 운영자 함수 이름은 반드시 `admin_`으로 시작한다(테스트가 이름으로 찾음).
- 문구는 해요체, 누르는 곳은 44px 이상, 색과 모서리는 `globals.css` 토큰만. 새 표시는 `docs/디자인시스템.md`에 먼저 적는다.
- 커밋은 한국어로 짧게. 코드와 PR에 모델 이름, 실제 초대 링크, 개인정보를 넣지 않는다.
- PR마다 마지막에 [전체 확인](#전체-확인)을 돌린다.

## Review Focus

1. 코드가 DB보다 먼저 배포됨 → 새 메뉴만 숨고 기존 화면은 그대로 (작업 4)
2. 통계 트리거 안에서 오류가 남 → 방 만들기·참여·확정·삭제는 그대로 성공 (작업 11)
3. 의견을 보내다 인터넷이 끊기거나 두 번 누름 → 쓴 내용이 남고 하나만 저장 (작업 7)
4. 통계 수집을 껐다 켬 → 빠진 날이 0명으로 보이지 않고, 그날이 낀 비율은 계산하지 않음 (작업 12)
5. 2단계 인증 등록을 하다 창을 닫음 → 다음에 들어와도 새로 등록할 수 있음 (작업 5)

## 순서와 파일

| PR | 작업 | 새로 만드는 주요 파일 |
|---|---|---|
| 0 백업 보완 | 1 | (워크플로 수정) |
| 1 도움말 | 2 | `lib/guide.ts`, `components/help/*`, `app/(main)/help/page.tsx` |
| 2 운영자 기반 | 3 · 4 · 5 | `0043_ops_base.sql`, `lib/features.ts`, `lib/admin.ts`, `app/(admin)/*`, `components/admin/*` |
| 3 의견 | 6 · 7 | `0044_feedback.sql`, `lib/feedback.ts`, `components/feedback/*` |
| 4 새 소식 | 8 | `0045_news.sql`, `lib/news.ts`, `components/news/*` |
| 5 통계 수집 | 9 · 10 · 11 · 12 | `0046_stats.sql`, `components/layout/DayPing.tsx`, `app/api/guest/signup/route.ts` |
| 6 대시보드 | 13 · 14 | `0047_admin_stats.sql`, `lib/adminStats.ts`, `components/admin/Dashboard.tsx` 등 |
| 시행 | 15 | (약관 버전과 처리방침 교체) |

PR 0과 1은 서로 상관없이 먼저 할 수 있다. 3과 4는 2 다음, 5는 4 다음, 6은 5 다음.

---

## PR 0 · 백업 보완

### Task 1: 백업이 빠짐없이 되고, 안 되면 실패로 보이게

**Files:**
- Modify: `.github/workflows/db-keepalive-backup.yml`, `docs/운영-백업복구.md`, `HANDOFF.md`
- Test: `supabase/tests/restore-drill.sh`

**Interfaces:** Produces: 주간 백업 범위 `-n public -n auth -n guest_private -n record_private`

- [ ] **Step 1: 연습 스크립트가 빠진 표를 실패로 보게** 고친다. `missing`이 비어 있지 않으면 `bad=1`.
- [ ] **Step 2:** `bash supabase/tests/run-local.sh && bash supabase/tests/restore-drill.sh` → 실패. `guest_private.sessions`, `record_private.answers`, `record_private.batches`가 빠졌다고 나옴.
- [ ] **Step 3: 워크플로를 고친다.** `pg_dump` 범위에 두 스키마를 더하고, 비밀값 확인 단계는 `skip=1` 대신 `exit 1`, 뒤 단계의 `if: steps.check...`는 지우고, `upload-artifact`에 `if-no-files-found: error`. `keepalive` 작업은 그대로 둔다.
- [ ] **Step 4:** Step 2 명령을 다시 → "복구 연습 통과".
- [ ] **Step 5:** 운영-백업복구.md 2장 표와 5장 3번, HANDOFF "운영"을 지금 상태로 고치고 커밋: `백업 범위 보완하고 빠지면 실패로 표시`.

PR 설명에 적을 것: 비밀값을 넣기 전까지 매주 월요일 실행이 **빨간색으로 실패**하고 GitHub가 메일을 보낸다(일부러 그렇게 함). 비밀값 등록과 첫 시험 복구는 이누가 5장 순서로 한다.

---

## PR 1 · 도움말

### Task 2: 도움말 화면과 화면 안 도움말 버튼

**Files:**
- Create: `lib/guide.ts`, `lib/guide.test.ts`, `components/help/HelpView.tsx`, `components/help/HelpButton.tsx`, `app/(main)/help/page.tsx`
- Modify: `components/layout/Header.tsx`, `components/common/MoreMenu.tsx`, `lib/nav.ts`, `components/avail/AvailView.tsx`, `components/room/RoomBoard.tsx`, `components/records/RecordsView.tsx`, `docs/디자인시스템.md`

**Interfaces:** Produces
```ts
// lib/guide.ts
export type HelpId = "tabs" | "days" | "offline" | "event" | "answer" | "confirm" | "invite" | "record" | "push";
export type HelpGroup = "홈" | "모임방" | "초대" | "기록" | "알림";
export type HelpItem = { id: HelpId; group: HelpGroup; q: string; steps: string[]; go: { href: string; label: string } };
export const HELP: readonly HelpItem[];
export function searchHelp(q: string, group: HelpGroup | null): HelpItem[];
// components/help/HelpButton.tsx
export default function HelpButton(props: { id: HelpId; label?: string }): JSX.Element; // 누르면 Sheet
// MoreMenu의 MenuItem에 추가
type MenuItem = { label: string; onSelect: () => void; danger?: boolean; count?: number; divider?: boolean }; // divider: 이 항목 위에 선
```

- [ ] **Step 1: 테스트** `lib/guide.test.ts`
```ts
test("모든 도움말에 질문·설명·갈 곳이 있고 id가 겹치지 않음", () => {
  assert.equal(new Set(HELP.map((h) => h.id)).size, HELP.length);
  for (const h of HELP) { assert.ok(h.q && h.steps.length >= 1 && h.steps.length <= 4); assert.match(h.go.href, /^\//); }
});
test("찾기는 띄어쓰기와 대소문자를 무시하고 설명 글도 봄", () => {
  assert.ok(searchHelp("여러날", null).some((h) => h.id === "days"));
  assert.ok(searchHelp("테스트 알림", null).some((h) => h.id === "push"));
  assert.deepEqual(searchHelp("zzz", null), []);
  assert.ok(searchHelp("", "기록").every((h) => h.group === "기록"));
});
```
- [ ] **Step 2:** `node --import ./node_modules/jiti/lib/jiti-register.mjs --test lib/guide.test.ts` → 모듈이 없어 실패.
- [ ] **Step 3: `lib/guide.ts`** 를 쓴다. 문구는 `prototype.html`의 `GUIDE`를 옮기되(`home` → `tabs`), 각 단계를 실제 화면에서 눌러 보며 버튼 이름이 맞는지 확인해 고친다. `event`(일정을 추가하고 고치려면요?)는 새로 쓴다.
- [ ] **Step 4:** Step 2 → 통과.
- [ ] **Step 5: 화면.** `/help`는 검색칸, 묶음 `Chip`, 펼치는 목록. `/help#<id>`로 오면 그 항목이 펼쳐진 채 보인다. `isDetail`에 `/help`를 더하고 `TopBar`를 쓴다. 페이지는 `export const instant = false`. Header 메뉴 맨 아래에 구분선과 [도움말]. `HelpButton`은 모임 가능일 위쪽 줄(`days`), 모임방 상세 꼬리표 줄과 내 응답 수정 위쪽 바(`answer`, 게스트에게는 숨김), 기록 안내 화면과 기록 ⋯ 메뉴(`record`)에 둔다. 시트에는 설명과 [도움말 모두 보기]만 있고, 고치던 내용이 있는 내 응답 수정에서는 그 버튼도 숨긴다.
- [ ] **Step 6: 눌러 보기.** 390·320·1280에서 가로 넘침이 없고, 응답을 고치던 중 시트를 열었다 닫아도 고친 값이 남고, `HostGuide`가 떠 있을 때 겹치지 않는지 본다.
- [ ] **Step 7:** 전체 확인 → 커밋 `도움말 추가`.

도움말은 DB 없이 먼저 나가야 하므로 **공개 설정으로 끄는 대상이 아니다.**

---

## PR 2 · 운영자 기반

### Task 3: 0043 권한, 공개 설정, 작업 기록

**Files:** Create: `supabase/migrations/0043_ops_base.sql`, `supabase/rollback/0043.sql`, `supabase/tests/ops_access.sql` · Modify: `supabase/tests/run-local.sh`, `supabase/tests/stub.sql`(필요하면)

**Interfaces:** Produces
```sql
app_admins(user_id uuid pk → profiles on delete cascade, role text check in ('owner','viewer'), created_at)
admin_log(id bigint identity pk, at timestamptz, admin uuid → profiles on delete set null, action text, target text)
feature_flags(key text pk, level smallint check 0..2, first_on_at timestamptz, changed_at timestamptz)  -- 0 비활성 1 테스트 2 전체
feature_testers(user_id uuid pk → profiles on delete cascade, created_at)
_ops_role() returns text        -- 'none' | 'mfa' | 'viewer' | 'owner'. aal은 auth.jwt()->>'aal'
_admin(p_owner boolean) returns void      -- 아니면 raise 'not found' errcode '42501'
_log(p_action text, p_target text) returns void
_feature(p_key text, p_user uuid) returns boolean   -- level 2, 또는 level 1이고 테스트 사용자
_outsider(p_user uuid) returns boolean    -- 운영자나 테스트 사용자면 false. 통계에 넣을 사람인지
ops_nightly() returns void                -- 1년 지난 admin_log 지우기. 0044·0046이 이어서 바꿈
-- 로그인한 사람
admin_state() returns text                -- 자기 상태만. 'none'이면 화면은 404
my_features() returns jsonb               -- {"keys":["feedback"]}
-- owner만
admin_flags() returns jsonb               -- {"flags":[{key,level,changed_at}],"testers":["닉네임"]}
admin_set_flag(p_key text, p_level int) returns void
admin_tester(p_nick text, p_on boolean) returns text   -- 'ok' | 'not_found'
admin_logs(p_before bigint default null) returns jsonb -- 50개씩
```

- [ ] **Step 1: 테스트** `ops_access.sql`(끝에 rollback). 사람 6명: 비로그인, 일반 회원, 방장, `owner`인데 `aal1`, `viewer` `aal2`, `owner` `aal2`. 확인하는 것:
```sql
-- 앞으로 생기는 함수도 자동으로 걸리게 이름으로 모두 부름. 인자는 모두 null
for f in select p.oid::regprocedure sig, p.proname, p.pronargs from pg_proc p
  where p.pronamespace='public'::regnamespace and p.proname like 'admin\_%' and p.proname <> 'admin_state' loop
  assert not has_function_privilege('anon', f.sig, 'execute');
  -- 일반 회원·방장·owner aal1은 모두 42501. viewer는 admin_stats만 통과
end loop;
-- 새 표는 anon·authenticated가 읽기·쓰기 모두 못 함
foreach t in array array['app_admins','admin_log','feature_flags','feature_testers'] ...
-- 일반 회원의 admin_state() = 'none', owner aal1 = 'mfa', owner aal2 = 'owner'
-- 회원이 자기 profiles·user_settings를 고쳐도 admin_state()는 'none'
-- level 0: 아무도, 1: 테스트 사용자만, 2: 모두 my_features에 나옴
-- 처음 2가 될 때만 first_on_at이 채워지고, 껐다 켜도 그대로. changed_at은 매번 바뀜
-- 알 수 없는 key·범위 밖 level은 거절. 바꾼 것은 admin_log에 한 줄
```
- [ ] **Step 2:** `run-local.sh`에서 `.sql` 점검이 실패하면 끝값도 실패(`ok=1`)가 되게 고친다(지금은 글자만 나옴). 돌려서 `ops_access.sql` 실패를 본다.
- [ ] **Step 3: `0043_ops_base.sql`** 을 쓴다. `feature_flags`의 기능 이름(`feedback`, `news`, `stats`)은 **그 기능의 마이그레이션**(0044 · 0045 · 0046)이 0으로 넣고 되돌리기에서 뺀다. 만들기 전에 전체로 켜서 `first_on_at`(통계 시작일)이 틀어지지 않게. `cron.schedule('moa-ops-nightly', '20 15 * * *', ...)`(한국 시간 00:20). 운영자를 넣는 함수는 만들지 않고, 넣는 SQL을 파일 맨 위 주석에 적는다.
- [ ] **Step 4: 되돌리기 파일.** 먼저 예약 작업과 함수, 그다음 표. 맨 위에 "표를 지우기 전에 내보내기"를 적는다. 점검에서 되돌린 뒤 기존 표 해시가 같은지 본다.
- [ ] **Step 5:** `bash supabase/tests/run-local.sh` → 모두 `ok`, 끝값 0. 커밋 `운영자 권한과 기능 공개 설정 DB`.

### Task 4: 기능 공개를 화면에서 읽기

**Files:** Create: `lib/features.ts`, `lib/features.test.ts` · Modify: `lib/session.tsx`, `components/layout/Header.tsx`

**Interfaces:** Produces
```ts
export type FeatureKey = "feedback" | "news" | "stats";
export type Features = { keys: FeatureKey[]; news: number }; // news: 안 읽은 소식 수
export const NO_FEATURES: Features;
export function parseFeatures(v: unknown): Features;          // 모르는 값은 버림
export function useFeatures(): Features & { on: (k: FeatureKey) => boolean; reload: () => void };
export function clearFeatures(): void;                        // session onSwitch에서 부름
```

- [ ] **Step 1: 테스트**
```ts
test("못 읽거나 모양이 다르면 모두 꺼짐", () => {
  for (const v of [null, undefined, "x", {}, { keys: "news" }]) assert.deepEqual(parseFeatures(v), NO_FEATURES);
});
test("모르는 이름은 버림", () => assert.deepEqual(parseFeatures({ keys: ["news", "zzz"], news: 2 }), { keys: ["news"], news: 2 }));
test("앞사람 답이 늦게 와도 다음 사람에게 보이지 않음", ...); // 계정 A 요청 → clearFeatures → A 답 도착 → NO_FEATURES
```
- [ ] **Step 2:** 돌려서 실패 확인 → **Step 3:** 구현(모듈 캐시 + `useSyncExternalStore`, 화면으로 돌아오면 다시 읽되 10분에 한 번). 실패는 `NO_FEATURES`이고 토스트를 띄우지 않는다.
- [ ] **Step 4:** 통과 확인. `tests/session-browser.mjs`의 가짜 서버에서 `my_features`가 404일 때 홈과 ⋯ 메뉴가 지금처럼 보이는 시나리오를 더해 돌린다.
- [ ] **Step 5:** 커밋 `기능 공개 설정 읽기`.

### Task 5: `/admin` 틀, 2단계 인증, 기능 공개와 작업 기록 화면

**Files:**
- Create: `app/(admin)/layout.tsx`, `app/(admin)/admin/{page,flags/page,log/page}.tsx`, `app/not-found.tsx`, `lib/admin.ts`, `components/admin/{AdminShell,MfaGate,FlagsView,LogView}.tsx`, `tests/admin-browser.mjs`
- Modify: `tests/session-browser.sh`(한 번 빌드한 뒤 `tests/*-browser.mjs`를 모두 돌림), `lib/supabase/server.ts`(서버 컴포넌트에서 쿠키를 못 쓸 때 오류를 삼킴), `app/robots.txt`는 이미 막혀 있어 그대로

**Interfaces:** Produces
```ts
// lib/admin.ts
export type AdminState = "none" | "mfa" | "viewer" | "owner";
export type AdminTab = { href: string; label: string; icon: IconName; ownerOnly: boolean };
export const ADMIN_TABS: readonly AdminTab[]; // 이 PR: 기능 공개, 작업 기록. 뒤 PR이 자기 줄을 더함
// components/admin/AdminPage.tsx: 화면마다 감쌈. 서버에서 admin_state를 부름. none·오류·함수 없음 → notFound()
// (틀에서만 막으면 화면 내용이 HTML에 함께 실릴 수 있어 화면마다 확인)
```

- [ ] **Step 1: 브라우저 테스트** `tests/admin-browser.mjs`(기존 `session-browser` 방식의 가짜 서버). 시나리오: `none`이면 `/admin`과 `/admin/flags` 모두 "페이지를 찾을 수 없어요"이고 운영자 문구가 HTML에 없음 / 함수가 없어도 같은 화면 / `mfa`이고 등록된 기기가 있으면 6자리 입력만 / 등록하다 만 기기(unverified)가 있으면 지우고 새 QR / `viewer`에게 기능 공개 탭이 없음 / `owner`가 끄면 확인 창 뒤에 저장, 실패하면 원래 값으로 돌아감.
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3: 구현.** `MfaGate`는 `sb().auth.mfa`의 `listFactors → unenroll(미완료) → enroll({factorType:'totp'}) → challengeAndVerify`. 끝나면 `router.refresh()`. QR은 `data.totp.qr_code`, 아래에 직접 입력할 `secret`. 두 값은 저장하거나 기록하지 않는다. 틀은 PC 왼쪽 메뉴, 모바일 위쪽 가로 메뉴이고 `Header`와 `BottomTab`은 쓰지 않는다. `/admin`은 볼 수 있는 첫 탭으로 보낸다. 서버 틀에서 로그인 정보를 읽는 부분은 `<Suspense>` 안에 둔다(작업 전에 `node_modules/next/dist/docs/`의 not-found와 loading 문서 확인. 스트리밍이 시작되면 HTTP 상태가 200일 수 있으니 테스트는 화면으로 판단).
- [ ] **Step 4:** Step 1 통과, 320·390·768·1280에서 넘침 없음.
- [ ] **Step 5:** `docs/moa-2.0/phase-2/ops.md`에 운영자 추가·삭제 SQL, 인증 앱을 잃었을 때, 공개 설정 되돌리는 법을 적고 전체 확인 → 커밋 `운영자 화면 틀과 2단계 인증`.

운영에서 확인할 것(PR에 적음): Supabase 대시보드에서 TOTP가 켜져 있는지, 명단에 넣자마자 인증을 등록했는지, `beta1~3`을 테스트 사용자로 넣었는지.

---

## PR 3 · 의견 보내기

### Task 6: 0044 의견 DB

**Files:** Create: `supabase/migrations/0044_feedback.sql`, `supabase/rollback/0044.sql`, `supabase/tests/feedback.sql` · Modify: `supabase/tests/ops_access.sql`(표 목록에 `feedback`)

**Interfaces:** Produces
```sql
feedback(id bigint identity pk, user_id → profiles on delete cascade, kind text in ('bug','idea','pain','other'),
  screen text in ('home','avail','room','records','friends','notifications','account','unknown'),
  body text check 5..1000, wide boolean, want_reply boolean, status text in ('new','reviewing','planned','done') default 'new',
  dup_of bigint → feedback on delete set null, reply text check <=1000, replied_at, done_at, created_at)
send_feedback(p_kind text, p_screen text, p_body text, p_wide boolean, p_reply boolean) returns text  -- 'ok' | 'limit' | 'same'
my_feedback() returns jsonb   -- [{id,kind,screen,body,status,want_reply,reply,created_at}]
admin_feedback(p_status text default null, p_before bigint default null) returns jsonb -- {items(user_id 없음), counts}
admin_feedback_set(p_id bigint, p_status text, p_dup bigint) returns void
admin_feedback_reply(p_id bigint, p_text text) returns void
```

- [ ] **Step 1: 테스트** `feedback.sql`: 한국 날짜로 하루 5개까지 `ok`, 6번째 `limit` / 1분 안에 같은 내용이면 `same`이고 줄은 하나 / 공개가 꺼져 있으면 보내기 거절, 보낸 목록은 보임 / 남의 의견은 `my_feedback`에 없음 / `admin_feedback` 결과에 `user_id`와 닉네임이 없음 / `viewer`는 거절 / 묶음은 한 단계만(자기 자신, 이미 묶인 것, 딸린 것이 있는 의견은 거절)이고 원본 상태를 바꾸면 묶인 것도 바뀜 / 답변을 원하지 않은 의견에는 답변 거절 / 첫 답변만 `feedback_reply` 알림 한 줄이고 본문은 들어가지 않으며, 고치면 알림 없음 / 탈퇴하면 의견도 지워짐 / `ops_nightly`가 완료 1년 지난 것만 지움 / `admin_log`에 본문이 없음.
- [ ] **Step 2:** 실패 확인 → **Step 3:** 구현. 하루 한도는 회원별 `pg_advisory_xact_lock` 안에서 센다. → **Step 4:** `run-local.sh` 모두 ok → **Step 5:** 커밋 `의견 보내기 DB`.

### Task 7: 의견 화면(회원, 운영자)과 답변 알림

**Files:** Create: `lib/feedback.ts`, `components/feedback/FeedbackView.tsx`, `app/(main)/feedback/page.tsx`, `components/admin/FeedbackAdmin.tsx`, `app/(admin)/admin/feedback/page.tsx`, `tests/phase2-browser.mjs` · Modify: `Header.tsx`, `lib/nav.ts`, `lib/admin.ts`, `lib/report.ts`(화면 `feedback`), `app/api/push/route.ts`, `NotificationsView.tsx`, `MeView.tsx`

**Interfaces:** Consumes: 작업 4 `useFeatures`, 작업 6 함수. Produces: `KIND_LABEL`, `SCREEN_LABEL`, `STATUS_LABEL`(접수 · 검토 중 · 반영 예정 · 완료)

- [ ] **Step 1: 브라우저 테스트**: 5자 미만이면 [보내기]가 꺼짐 / 빠르게 두 번 눌러도 요청 한 번 / 통신 실패면 쓴 내용이 남고 "보내지 못했어요. 다시 시도해 주세요." / 다른 화면에 갔다 와도 쓰던 내용이 남고(`sessionStorage`), 보내거나 로그아웃하면 지워짐 / `limit`이면 "오늘은 5개까지 보낼 수 있어요" / 운영자가 답하면 [내가 보낸 의견]에 답변이 보임 / 콘솔에 의견 본문이 없음.
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3: 구현.** 화면과 문구는 시안대로. ⋯의 [의견 보내기]는 연 화면을 `?from=`으로 넘겨 발생 화면을 미리 고른다. 알림 종류 `feedback_reply`: 알림창 "보낸 의견에 답변이 왔어요" → `/feedback?tab=mine`, 푸시 제목 "MOA · 의견 답변", 알림 설정에 묶음 "문의 > 의견 답변" 추가.
- [ ] **Step 4:** 통과, 시안과 비교(390·1280) → **Step 5:** 전체 확인, 커밋 `의견 보내기와 처리 화면`.

**만들면서 정한 것**
- `?from=`에는 주소가 아니라 정해진 화면 이름만 넘긴다. 방 주소의 id가 다른 주소에 남지 않게.
- 묶인 의견은 원본의 상태만 따라가고 답변은 따라가지 않는다. 묶인 동안에는 상태를 따로 바꿀 수 없다.
- 한도가 찼어도 1분 안에 다시 보낸 같은 내용은 `same`(이미 받음)이다. 답을 못 받고 다시 누른 사람에게 실패로 보이지 않게.
- 알림 설정의 "문의 > 의견 답변"은 기능이 켜진 사람에게만 보인다.
- `/admin`의 첫 화면은 의견이다. 그래서 0043과 0044는 이어서 적용한다.

---

## PR 4 · 새 소식

### Task 8: 0045 새 소식 DB와 화면

**Files:** Create: `supabase/migrations/0045_news.sql`, `supabase/rollback/0045.sql`, `supabase/tests/news.sql`, `lib/news.ts`, `components/news/NewsView.tsx`, `app/(main)/news/page.tsx`, `components/admin/NewsAdmin.tsx`, `app/(admin)/admin/news/page.tsx` · Modify: `Header.tsx`, `MoreMenu.tsx`, `lib/nav.ts`, `lib/admin.ts`, `lib/features.ts`, `docs/디자인시스템.md`, `ops_access.sql`

**Interfaces:** Produces
```sql
announcements(id bigint identity pk, kind text in ('notice','update'), title text check 1..40, body text check 1..2000,
  help text, status text in ('draft','published') default 'draft', published_at, updated_at, created_at)
user_settings.news_seen_at timestamptz not null default now()
news_list() returns jsonb                       -- 게시된 것 50개, {id,kind,title,body,help,published_at,is_new}
news_seen(p_until timestamptz) returns void     -- greatest(지금 값, least(p_until, now()))
my_features() → {"keys":[...],"news":n}         -- 0043 함수를 바꿈. news가 꺼져 있으면 0
admin_news() returns jsonb
admin_news_save(p_id bigint, p_kind text, p_title text, p_body text, p_help text) returns bigint
admin_news_publish(p_id bigint, p_on boolean) returns void
```

- [ ] **Step 1: 테스트** `news.sql`: 적용 전에 가입한 회원의 안 읽은 수는 0 / 게시하면 1, 읽으면 0 / 목록을 연 뒤 새로 게시된 글은 `news_seen`을 불러도 새 글로 남음 / 게시 중인 글을 고쳐도 새 글로 돌아오지 않음 / 내렸다 다시 게시하면 새 글 / 임시 저장 글은 회원에게 안 보임 / `notifications`에 줄이 생기지 않음 / 칸을 더한 뒤 `user_settings`의 나머지 값 해시가 같음.
- [ ] **Step 2:** 실패 확인 → **Step 3:** DB 구현 → **Step 4:** `run-local.sh` 모두 ok.
- [ ] **Step 5: 화면.** `tests/phase2-browser.mjs`에 추가: 새 글이 있으면 ⋯에 `navy` 점과 메뉴 숫자, 버튼 이름은 "메뉴, 새 소식 있음" / 목록을 열면 점이 사라지고 이번에 본 새 글 표시는 화면을 떠날 때까지 남음 / 팝업이 뜨지 않음 / 본문에 `<script>`를 써도 글자로 보임. 본문은 `Markdown`으로 그린다. 운영자 화면은 미리보기, 임시 저장, 게시(확인 창), 내리기.
- [ ] **Step 6:** 디자인 시스템에 "새 소식 표시: ⋯ 오른쪽 위 8px `navy` 점, `cream` 테두리" 추가 → 전체 확인 → 커밋 `새 소식`.

**만들면서 정한 것**
- 기능이 꺼지면 `news_list`도 거절한다(의견과 달리 회원이 쓴 글이 아니라 보여 줄 까닭이 없음).
- 임시 저장을 지우는 버튼은 없다. 쓰지 않는 글은 고쳐서 다시 쓴다.
- 게시가 실패하면 쓴 글은 임시 저장으로 남고, 다시 누르면 같은 글로 이어진다.
- `Markdown`이 `|`만 있는 줄에서 멈추고 닫지 않은 `**`의 글자를 지우던 것을 고쳤다. 약관에는 그런 줄이 없어 드러나지 않았다.

---

## PR 5 · 이용 통계 수집 (꺼진 채로)

### Task 9: 처리방침 개정안

**Files:** Create: `docs/약관/개정안/개인정보처리방침.md`, `docs/약관/개정안/공지.md`

- [ ] **Step 1:** 지금 처리방침을 복사해 고친다. 넣을 내용: 목적(서비스 개선을 위한 이용 통계), 항목(접속한 날짜, 모바일/PC 구분, 처음 모임에 참여하고 처음·두 번째로 방을 만든 때, 보낸 의견), 게스트 항목(닉네임, 낸 시간, 참여 통계), 보유 기간(방문일 90일, 방·게스트 통계 13개월, 첫 참여·개설 시각은 탈퇴할 때까지, 완료된 의견 1년), 모으지 않는 것.
- [ ] **Step 2:** 실제와 다른 기존 문장을 표로 정리해 PR에 적는다(예: 태그 받음, 1년 미접속 삭제, Supabase 지역 "예정"). **시행일과 문의 이메일은 이누에게 받는다.** 임의로 채우지 않는다.
- [ ] **Step 3:** 커밋 `처리방침 개정안`. 화면에 나오는 `docs/약관/개인정보처리방침.md`는 작업 15에서 바꾼다.

### Task 10: 0046 표와 트리거

**Files:** Create: `supabase/migrations/0046_stats.sql`, `supabase/rollback/0046.sql`, `supabase/tests/stats_collect.sql` · Modify: `ops_access.sql`

**Interfaces:** Produces
```sql
stat_days(user_id → profiles on delete cascade, day date, mobile boolean, pc boolean, pk(user_id, day))
stat_rooms(room_id uuid pk /* FK 없음 */, created_at, mode text, first_confirmed_at, deleted_at, test boolean)
stat_members(user_id uuid pk → profiles on delete cascade, first_room_at, second_room_at, first_join_at,
  by_link boolean, old_room boolean default false, old_join boolean default false)   -- old_*: 수집 전에 이미 했음
stat_guests(guest_id uuid pk /* FK 없음 */, joined_at, submitted_at, converted boolean default false, test boolean)
stat_daily(day date, metric text, num int, den int, pk(day, metric))
_stats_on(p_user uuid) returns boolean   -- _feature('stats') 이고 user_settings.terms_version >= 3
track_day(p_wide boolean) returns void   -- 로그인한 사람. 한국 날짜로 한 줄
stats_guest_signup(p_user uuid, p_secrets text[]) returns void  -- service_role만
```

- [ ] **Step 1: 테스트** `stats_collect.sql`: 수집이 꺼져 있거나 약관 2에 머문 회원은 아무 표에도 줄이 없음 / 켠 뒤 방 만들기 → `stat_rooms` 1줄, 확정 → `first_confirmed_at`, 취소 후 재확정해도 처음 값, 방식 변경 반영, 방 삭제 → 줄은 남고 `deleted_at` / 방장을 넘겨도 새 방장의 `first_room_at`은 비어 있음 / 링크와 친구 초대 구분, 나갔다 다시 들어와도 처음 값 / 켜기 전에 방을 만들었거나 참여한 회원은 `old_*`가 참 / 게스트 참여·제출·나감 뒤에도 줄 유지 / 탈퇴하면 `stat_days`·`stat_members` 줄이 사라짐 / 같은 날 모바일과 PC로 오면 한 줄에 둘 다 참 / 통계 표의 칸 이름 목록이 위와 정확히 같음(제목·이름·코드 칸이 생기면 실패).
- [ ] **Step 2:** 실패 확인.
- [ ] **Step 3: 구현.** 트리거는 `rooms`(insert, `confirmed_at`·`meet_mode` update, delete), `room_members`(insert, 만든 사람 줄은 제외: `user_id = host_id and joined_at = created_at`), `room_guests`(insert, `submitted_at` update). 이미 줄이 있는 방·게스트의 뒷일은 스위치와 상관없이 적는다. 방의 `test`는 만든 사람, 게스트의 `test`는 방장의 `not _outsider`. `admin_set_flag`를 바꿔 `stats`가 **처음** 2가 될 때 `_stats_mark_old()`로 남아 있는 방장과 참여자를 `old_*`로 적는다.
- [ ] **Step 4:** `run-local.sh` 모두 ok → 커밋 `이용 통계 수집 DB`.

### Task 11: 통계가 서비스를 막지 않는지, 방문과 게스트 가입 표시

**Files:** Create: `components/layout/DayPing.tsx`, `lib/dayPing.ts`, `lib/dayPing.test.ts`, `app/api/guest/signup/route.ts`, `supabase/tests/stats_safe.sql` · Modify: `app/(main)/layout.tsx`, `components/signup/TermsAgree.tsx`, `components/auth/GuestRoom.tsx`, `0046_stats.sql`

**Interfaces:** Produces
```ts
export function pingKey(uid: string, day: DateStr, wide: boolean): string;
export function shouldPing(last: string | null, uid: string, now: Date, wide: boolean): boolean; // 한국 날짜 기준
// POST /api/guest/signup: 본문 없음. 늘 204. moa-guest-* 쿠키만 읽음
```

- [ ] **Step 1: 테스트** `stats_safe.sql`: `stat_rooms`·`stat_members`·`stat_guests`에 늘 실패하는 제약을 걸고도 `create_room`, `join_by_code`, 게스트 참여, `confirm_room`, `delete_room`, `withdraw`가 모두 성공하고 기존 표 결과가 같음. `dayPing.test.ts`: 한국 자정 전후로 날짜가 바뀜, 계정이나 너비 구분이 바뀌면 다시 보냄, 같은 날은 한 번.
- [ ] **Step 2:** 실패 확인 → **Step 3:** 트리거 몸통을 `exception when others then raise warning 'stats: %', sqlstate`로 감싼다(값은 기록하지 않음).
- [ ] **Step 4: 화면.** `DayPing`은 회원이고 `stats`가 켜졌을 때만, 처음 열 때와 화면으로 돌아올 때 확인한다. 실패하면 조용히 두고 다음에 다시 보낸다. 게스트 가입은 `TermsAgree`에서 **처음 동의**를 저장한 뒤 `/api/guest/signup`을 부르고 기다리지 않는다. 서버는 origin과 `getClaims()`를 확인하고, DB는 `profiles.created_at`이 하루 안이며 게스트 참여가 30일 안일 때 `converted`만 참으로 한다. 누가 가입했는지는 적지 않는다.
- [ ] **Step 5:** 게스트 참여 화면의 안내 글 아래에 처리방침 보기를 붙인다(`TermsViewer`, 비로그인 화면이라 본문은 서버에서 내려 줌).
- [ ] **Step 6:** 브라우저 테스트에 추가: 수집이 꺼져 있으면 `track_day` 요청 0번, 켜지면 새로고침 3번에 1번, 실패해도 화면 그대로. → 전체 확인 → 커밋 `방문과 게스트 가입 표시`.

### Task 12: 밤마다 합계

**Files:** Modify: `0046_stats.sql` · Create: `supabase/tests/stats_daily.sql`

**Interfaces:** Produces
```sql
_stats_covered(p_from date, p_to date) returns boolean  -- 그 사이 모든 날에 'dau' 줄이 있는지
_stats_roll(p_day date) returns void                    -- 하루치. 다시 돌려도 같은 값
-- metric: dau, wau, mau, dev_mobile, dev_pc, dev_both, d7, d30, confirm14, second30, invite_host30, guest_signup30
```

계산은 [plan.md](./plan.md) 5장을 따르고, 비율은 **관찰 기간이 끝난 날**의 줄에 분자와 분모를 적는다. `D`가 그날일 때:

| metric | 분모 | 분자 |
|---|---|---|
| `d7` / `d30` | 가입일이 D−7 / D−30인 회원 | 가입 1~7일 / 24~30일 뒤 `stat_days`가 있는 회원 |
| `confirm14` | 만든 날이 D−14인 방(지워진 방 포함) | 만든 때부터 14일 안에 처음 확정 |
| `second30` | `first_room_at`이 D−30, `old_room` 아님 | 30일 안에 `second_room_at` |
| `invite_host30` | `first_join_at`이 D−30, `old_join`·`old_room` 아님, 그때까지 방을 만든 적 없음 | 30일 안에 `first_room_at` |
| `guest_signup30` | `joined_at`이 D−30인 게스트 | `converted` |

- [ ] **Step 1: 테스트** `stats_daily.sql`: 손으로 만든 회원·방·날짜로 위 표의 분자와 분모를 숫자로 비교 / 운영자와 테스트 사용자, `test` 방은 빠짐 / 한국 시간 23:59와 00:01이 다른 날 / 14일째 되는 시각의 바로 앞과 뒤 / 수집을 켠 날과 중간에 바꾼 날은 `dau` 줄이 없음 / 빠진 날이 낀 비율은 줄이 없음(0이 아님) / 밤 작업이 이틀 빠졌으면 다음 밤에 채움, 두 번 돌려도 같음 / 91일 된 방문일과 13개월 지난 방·게스트 줄만 지워지고 `stat_daily`는 남음 / 회원이 탈퇴해도 이미 적은 합계는 그대로.
- [ ] **Step 2:** 실패 확인 → **Step 3:** 구현. `dau`는 `stats` 단계가 2이고 `changed_at`이 그날 0시보다 앞일 때만 적는다. `ops_nightly`는 마지막으로 정리한 다음 날부터 어제까지 돌고, 한 부분이 실패해도 나머지는 한다.
- [ ] **Step 4:** `run-local.sh` 모두 ok → 전체 확인 → 커밋 `하루 합계`.

**만들면서 정한 것 (작업 9~12)**
- `_stats_mark_old()`는 만들지 않았다. 켜는 순간 **동의하지 않은 회원까지** 표시를 남기게 되기 때문이다. 대신 동의한 회원이 앱을 연 때(`track_day`)와 방을 만들거나 참여한 때에 본인 것만 확인한다(`_stats_seen`). 수집을 껐다 켠 사이에 처음 만든 방도 함께 걸러진다. `admin_set_flag`는 그대로다.
- 게스트는 방장이 새 처리방침에 동의한 방만 적는다. 그래서 `stats`를 실수로 먼저 켜도 시행 전에는 아무것도 모이지 않는다.
- `dau`는 그날 전에 약관 3에 동의한 회원이 한 명은 있어야 적는다. 먼저 켜 둔 날이 0명으로 남지 않게 한다.
- 밤 작업은 "마지막 다음 날부터"가 아니라 최근 30일을 다시 훑는다. 적힌 값은 바꾸지 않으므로 결과가 같고, 하루가 실패해도 다음 밤에 채워진다.
- `d30`은 24~30일째가 모두 수집됐으면 계산한다. 그래서 시작 31일 뒤가 아니라 8일 뒤부터 나올 수 있다(그 전에 가입한 회원의 재방문).
- 게스트가 방에서 나가면 열쇠가 지워져 그 뒤의 가입은 이어지지 않는다. 가입 전환은 실제보다 적게 나온다.
- 이용 통계 첫 방문은 회원의 기기 배치(768px)로 나누며, 창 크기를 바꾸면 그날은 "둘 다"가 된다.

---

## PR 6 · 현황과 이용 분석

### Task 13: 0047 통계 읽기

**Files:** Create: `supabase/migrations/0047_admin_stats.sql`, `supabase/rollback/0047.sql`, `supabase/tests/admin_stats.sql`, `lib/adminStats.ts`, `lib/adminStats.test.ts`

**Interfaces:** Produces
```sql
admin_stats(p_days int) returns jsonb   -- 7 | 30 | 90. viewer도 가능
```
```ts
export type Rate = { num: number; den: number } | null;             // null = 아직 자료 없음
export type AdminStats = {
  members: { total: number; joined: number };
  active: { today: number | null; wau: number | null; mau: number | null; days: { day: DateStr; n: number | null }[] };
  devices: { mobile: number; pc: number; both: number } | null;
  rates: Record<"d7" | "d30" | "confirm14" | "second30" | "invite_host30" | "guest_signup30", Rate>; // 최근 90일에 관찰이 끝난 집단의 합
  confirmDays: { median: number; n: number } | null;                  // 같은 집단의 방
  rooms: { created: number; confirmed: number | null; deleted: number | null; online: number; offline: number; unset: number };
  guests: number | null;
  records: { on: number; has: number; reviewed: number };
  since: DateStr | null; rolledAt: string | null;
};
export type MetricSource = "기존 DB" | "일부만 기존" | "새로 수집" | "미측정";
export const METRICS: readonly { id: string; group: string; name: string; source: MetricSource; num?: string; den?: string; note: string }[];
export function rateText(r: Rate, unit?: "명" | "개"): { main: string; sub: string };
```

- [ ] **Step 1: 테스트.** SQL: `viewer`와 `owner`만 되고 결과 글자에 회원·방 id와 닉네임이 없음 / 만든 방 수는 남아 있는 `rooms`와 수집 뒤 지워진 방을 겹치지 않게 더한 값 / 수집 전에는 `rates`가 모두 null / 기간 값이 7·30·90이 아니면 거절. TS:
```ts
assert.deepEqual(rateText({ num: 14, den: 25 }), { main: "56%", sub: "14/25명" });
assert.deepEqual(rateText({ num: 5, den: 11 }), { main: "5/11명", sub: "표본 적음" }); // 20 미만
assert.deepEqual(rateText({ num: 0, den: 0 }), { main: "자료 없음", sub: "" });
assert.deepEqual(rateText(null), { main: "자료 없음", sub: "" });
```
- [ ] **Step 2:** 실패 확인 → **Step 3:** 구현 → **Step 4:** 통과 → **Step 5:** 커밋 `통계 읽기`. `unit`의 기본값은 "명"이고 확정률만 "개"다.

### Task 14: 현황과 이용 분석 화면

**Files:** Create: `components/admin/{Dashboard,Analysis,DayChart,ShareBar}.tsx`, `app/(admin)/admin/analysis/page.tsx` · Modify: `app/(admin)/admin/page.tsx`, `lib/admin.ts`, `tests/admin-browser.mjs`, `docs/디자인시스템.md`

- [ ] **Step 1: 브라우저 테스트**: 숫자를 누르면 이용 분석의 그 지표가 펼쳐짐 / 수집 전 날짜는 회색 칸과 "자료 없음"이고 선이 0으로 이어지지 않음 / 차트를 키보드 좌우 키로도 움직이고 표로 볼 수 있음 / 불러오기 실패면 숫자 0 대신 [다시 시도] / `viewer`에게 의견·소식 탭과 "확인할 일"이 없음 / 320·390·768·1280 넘침 없음.
- [ ] **Step 2:** 실패 확인 → **Step 3:** 시안대로 구현. 나눔 막대 색은 `navy`, `sky`, `gray-strong`이고 늘 이름과 숫자를 함께 쓴다. → **Step 4:** 통과 → **Step 5:** 전체 확인, 커밋 `운영자 현황과 이용 분석`.

**만들면서 정한 것 (작업 13~14)**
- WAU · MAU · 기기는 **어제까지**의 값이다. 오늘은 끝나지 않은 하루라 그래프에 넣지 않고 "오늘 지금까지 N명"으로 따로 보인다.
- `rolledAt` 대신 `until`(마지막으로 정리한 날)을 돌려준다. 정리한 시각은 저장하지 않기 때문이다. 정리가 이틀 넘게 멈추면 WAU · MAU · 기기는 "자료 없음"이 된다.
- 최근 90일을 골라도 활성은 30일 활성을 보인다. 90일 활성은 모으지 않는다.
- "확인할 일"의 수(`todo`)는 같은 함수가 `owner`에게만 돌려준다.
- 기간 안에 모으지 않은 날이 있으면 확정·지워진 방 수에 "(모은 날만)"을 붙인다.
- 링크 초대와 친구 초대를 나눈 개설률은 하루 합계에 없어 화면에 넣지 않았다.

---

## 시행 (따로 승인)

### Task 15: 처리방침 시행과 수집 시작

**Files:** Modify: `docs/약관/개인정보처리방침.md`, `lib/auth.ts`, `lib/terms-content.ts`(필요하면), `HANDOFF.md`

- [ ] **Step 1:** `tests/session-browser.mjs`에 추가: 약관 2인 회원은 재동의 화면을 거쳐 보던 곳으로 돌아가고 데이터는 그대로 / 동의 전에는 `track_day`가 0번.
- [ ] **Step 2:** 개정안을 본문으로 옮기고 `TERMS_VERSION = 3`, `TERMS_CHANGES = ["서비스를 고치는 데 쓰려고 접속한 날짜와 기기 종류를 모아요", "일정 제목과 메모, 작품 이름은 모으지 않아요"]`.
- [ ] **Step 3:** 전체 확인 → 커밋 `처리방침 개정 시행`. **새 소식으로 알린 날부터 7일이 지난 뒤에만** 병합한다.

## 운영 적용 순서 (모두 이누의 승인 뒤)

1. PR 0 병합 → 비밀값 등록 → 백업 한 번 실행 → 시험 프로젝트에 복구.
2. 적용 직전에 백업을 한 번 더 실행하고 파일을 확인한다. DB 사용량도 본다.
3. `0043`부터 하나씩: 기존 표의 행 수와 내용 해시 → 적용 → 다시 비교(새 칸 `news_seen_at` 제외) → 되는지 확인 → 화면 병합.
4. 운영자 한 명을 명단에 넣고 바로 2단계 인증 등록. `beta1~3`을 테스트 사용자로 넣음.
5. 기능마다 테스트 공개로 이틀쯤 써 본 뒤 전체 공개.
6. 처리방침 변경을 새 소식으로 알림 → 7일 뒤 작업 15 병합 → `stats`를 전체로.

문제가 생기면 먼저 공개 설정을 끈다. 표를 지우는 되돌리기는 내보낸 뒤 마지막에 쓴다.

## 전체 확인

서로 상관없는 것은 동시에 돌린다. 빌드와 브라우저 테스트는 같은 `.next`를 쓰므로 차례로 한다.

```bash
npm run lint & npx tsc --noEmit & JITI_JSX=1 JITI_ALIAS="{\"@\":\"$PWD\"}" NEXT_PUBLIC_SUPABASE_URL=http://localhost NEXT_PUBLIC_SUPABASE_ANON_KEY=x node --import ./node_modules/jiti/lib/jiti-register.mjs --test lib/*.test.ts lib/records/*.test.ts & bash supabase/tests/run-local.sh & wait
```
```bash
bash tests/session-browser.sh && npm run build
```

통과 기준: 오류 0, `run-local.sh`에 "실패" 없음. PR에는 돌린 것과 돌리지 못한 것을 나눠 적고, 모바일·PC 화면을 붙인다. PR마다 `HANDOFF.md` 5장에 한 단락을 더한다.
