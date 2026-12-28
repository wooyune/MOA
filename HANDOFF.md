# MOA 개발 핸드오프

Claude Code에서 이어서 개발하기 위한 인수인계 문서입니다. 작업 전에 이 문서, `AGENTS.md`, `docs/`의 세 문서를 먼저 읽어주세요.

## 1. 서비스 한 줄 요약

친구들과 모임 날짜·시간을 맞추는 반응형 웹 서비스입니다. 각자 가능한 시간을 넣으면, 모임방에서 모두가 되는 날과 시간을 추천하고 방장이 확정합니다.

## 2. 기준 문서

| 문서 | 파일 | 원본 |
|---|---|---|
| 기획서 (최종) | `docs/기획서.md` | https://claude.ai/artifact/JdLujiHX6ka36kqwfRjT9q |
| 화면별 기능 정의서 | `docs/기능정의서.md` | https://claude.ai/artifact/4fJ9yyjTbaBdXZwdSsH9GA |
| 디자인 시스템 (C-01) | `docs/디자인시스템.md` | https://claude.ai/artifact/FXyaFQoWbDbVxo2hAz4ycM |

화면 시안은 `docs/design/`에 있습니다(아래 10장). 화면을 만들 때는 기능 정의서와 그 화면의 시안 PNG를 함께 봅니다.

기획서와 기능 정의서가 다르면 **기획서가 기준**입니다. 색·글자·모서리·아이콘·공통 컴포넌트는 **디자인 시스템 문서를 따릅니다.** 화면은 기능 정의서의 화면 ID(C-01, A-01 …) 단위로 하나씩 만듭니다.

## 3. 기술 스택과 제약

- Next.js 16.5 (App Router), React 19.3, Tailwind CSS 4.3, TypeScript
- Supabase (DB, 인증, 실시간), 로그인은 닉네임(태그 없이, 겹칠 수 없음)+비밀번호. 가입은 번호·닉네임·비밀번호·본인확인 답(인증 문자 없음, `phone_signup` RPC, 내부 이메일 `u<uid>@user.moa.test`, 번호는 auth.users.phone). 루틴 = 평소 플레이 가능 시간(시작부터 끝까지, `0041`)
- 카카오톡 공유는 쓰지 않음(초대 링크 복사로 대신). 디스코드·지도 링크는 방장이 [모임 안내]에 적음(2026-12-28부터, 참여자에게만 보임)
- 배포는 Vercel
- **유료 서버는 쓰지 않습니다.** 모든 서비스는 무료 플랜 안에서만 씁니다.

## 4. Next 16 주의사항 (이미 겪은 것)

- `next.config.ts`에 `cacheComponents: true`, `partialPrefetching: true`가 켜져 있습니다.
- `params`는 Promise입니다. `generateStaticParams`가 없는 동적 라우트는 `params`를 읽는 부분을 자식 컴포넌트로 빼고 `<Suspense>`로 감쌉니다. (`app/(main)/rooms/[id]/page.tsx` 참고)
- `usePathname` 같은 클라이언트 훅을 쓰는 컴포넌트도 `<Suspense>`로 감쌉니다. (Header의 NavMenu, (main) layout의 BottomTab)
- `LayoutProps<'/경로'>`, `PageProps<'/경로'>` 전역 타입을 씁니다.
- `next/font/google`은 쓰지 않고 시스템 폰트 스택(Pretendard 우선)을 씁니다.
- 새 API를 쓸 땐 `node_modules/next/dist/docs/`의 문서를 먼저 확인합니다.

## 5. 현재 코드 상태 (`main`)

모든 화면(A-01 ~ N-01)이 Supabase에 연결돼 있고, `npm run build` · `npm run lint` · `tsc`가 통과합니다. 테스트 계정 3개로 브라우저에서 처음부터 끝까지 확인했습니다.

**Supabase**
- 프로젝트: **`MOA-seoul`(`swehymokttayaptwyuwd`, 서울 ap-northeast-2)**. 2026-12-17에 아일랜드(`jdgoewuqjhichxdyukgy`, eu-west-1)에서 옮김(한국에서 요청마다 0.25초쯤 느려서). 사용자·비밀번호·일정·알림·친구·프로필 사진까지 그대로 옮겼고, 옮긴 뒤 행 수와 내용 해시가 같은 것을 확인함. 옛 프로젝트는 확인이 끝나면 대시보드에서 지움.
- 옮길 때 실DB에만 있고 파일에는 없던 것을 `0003b`·`0016b`·`0019b`·`0023_sync_live.sql`로 옮김. 이제 `0001`부터 차례로 적용하면 실DB와 같은 구조가 됨(새 Supabase 프로젝트는 anon에 표 권한을 다 열어 두므로 `0023`이 좁힘).
- `0023`에서 웹 푸시 서버(service_role)에 `notifications`·`user_settings`·`push_subscriptions` 읽기 권한을 줌. 예전 DB에는 이 권한이 없어서 자동 푸시가 늘 `sent: 0`으로 끝났음.
- `supabase/migrations/0001~0004` 실DB에 적용됨. 다른 사람에게 영향 주는 동작은 전부 SECURITY DEFINER RPC(`0002_functions.sql`)이고 알림도 그 안에서 넣음. pg_cron `run_jobs()` 5분마다(30분 전 리마인더, 2주 협의 기간, 지난 모임 이동, 30일 지난 알림 지우기).
- 클라이언트: `lib/supabase/{env,client,server}.ts`(`sb()`, `rpc()`), `proxy.ts`(비로그인 → /login?next=), `app/auth/callback`.

**화면별 파일**
| 화면 | 파일 | 브라우저 확인 |
|---|---|---|
| A-01~A-04 | `components/auth/*`, `components/signup/*` | 완료 |
| H-01/H-02 | `components/home/HomeView.tsx`, `components/calendar/EventEditor.tsx` | 완료 |
| R-01 | `components/room/RoomList.tsx` | 완료 |
| R-02 | `components/room/CreateRoom.tsx`, `InviteSheet.tsx` | 완료 (만들기 → 친구 불러오기 시트) |
| R-03~R-05 | `components/room/RoomView.tsx`(불러오기·묻는 창), `RoomFlow.tsx`(화면 하나, 회원·게스트 공통), `RoomBoard.tsx`(추천·달력·날짜 상세), `ResponseEditor.tsx`(내 응답 수정), `RoomConfirmed.tsx`, `RoomSettings.tsx` | 완료 (아래 "모임방 개편") |
| N-01 | `components/notifications/NotificationsView.tsx` | 완료 |
| F-01 | `components/friends/FriendsView.tsx`, `FriendCalendar.tsx`, `FriendDetail.tsx` | 완료 |
| M-01 | `components/me/MeView.tsx` | 완료 (탈퇴는 실제로 누르지 않음) |
| L-00~L-06 (나의 기록 1단계) | `components/records/*`, `lib/records/*`, `app/(main)/records/*` | 완료 (실DB `0024` 적용, 임시 계정으로 켜기 → 카테고리 고르기 → 미리보기 → 목록·작품 상세·PC 확인 뒤 계정 삭제) |

**나의 기록 (1단계, `0024_records.sql`)**
- 계획 문서 "MOA 나의 기록 디자인·개발 계획"의 1단계. 하단 탭 "기록"은 **모두에게 늘 보임**(이누 요청 2026-12-28, 마이그레이션 없음): 켜고 끄는 스위치와 [기록 시작하기] 단계를 없애고, `records_enabled`가 false면 앱을 열 때 `lib/session.tsx`가 `records_resume`으로 켬(서버 함수가 이 값을 봄). 어떤 일정을 모을지는 본인이 카테고리를 연결해야 정해짐. 연결한 카테고리(또는 "기본", 확정 모임은 `room_members.category_id`)의 **끝난** 일정만 `record_plays`에 한 줄. 예정·진행 중은 저장하지 않고 `lib/records/upcoming.ts`가 계산.
- 원본 키: 개인 일정 `e:<events.series_id>:<날짜>`, 확정 모임 `m:<room_id>`. `events.series_id`는 반복 일정을 "이 날만/이후 전부"로 쪼개도 같은 묶음(`lib/data.ts`가 이어 줌, 새 일정은 트리거가 자기 id).
- 수집은 `records_sync()`(security invoker, 1분 throttle). 기록 탭을 열 때·켜기·연결을 바꿀 때 부름. 사라진 회차는 입력이 없으면 지우고, 입력이 있으면 `source_gone`. 연결을 끊은 카테고리·`collect_from` 이전·쉬는 기간(`records_gaps`)은 건드리지 않음.
- 지운 작품의 원본 키는 `record_skips`에 남아 다시 수집되지 않음(계획 문서에 없던 표). 기록 전체 삭제는 컬렉션·연결까지 지움(메뉴는 그대로).
- 컬렉션 관리: 줄마다 ⋯(고치기 · 연결 해제 · 기록 옮기기 · 삭제). 연결을 끊을 때 "후기·별점 없는 자동 기록 지우기"를 고를 수 있음(`lib/records/api.ts` `pruneAutoRecords`, 손댄 회차·작품은 남김).
- `0024b_records_collection_edited.sql`: 직접 옮긴 작품(`record_works.collection_edited`)은 수집이 연결 컬렉션으로 되돌리지 않음. 실DB 적용됨(2026-12-17).
- `0024c_records_keep_source.sql`(실DB 적용됨, 2026-12-17): 일정 날짜를 옮기면 `records_move_occurrence`가 회차를 같은 줄 그대로 옮김(`lib/data.ts` updateEvent). 원본이 없어진 회차는 `records_resolve_source`로 남기기(직접 넣은 기록으로 전환, 다시 묻지 않음)·지우기. 일정 삭제 때 기록이 있으면 먼저 물음(EventEditor). 점검 `supabase/tests/records_0024c.sql`.
- 검색·통계 기간은 `lib/records/search.ts` `playInPeriod` 하나로(월·연도만 아는 회차는 그 달·그해 전체가 기간 안이어야 함, `search.test.ts`).
- 모바일 검색은 전체 화면(history 한 칸, 뒤로 가기로 닫힘), PC는 목록 위 입력칸.
- 점검: `supabase/tests/records_0024.sql`(임시 사용자 2명, 끝에 rollback, 0024b 포함).
- 2단계 `0025_record_details.sql`(실DB 적용됨, 2026-12-17): 회차 `people`(친구 id 또는 `local:<uuid>` 지인, 트리거가 친구 관계 확인)·`campaign`, 별점·한줄평·후기·스포일러(`components/records/Journal.tsx`), 작품 묶기·분리 `records_regroup`. 합치면 반복 일정 연결이 `record_work_series`로 옮겨져 다음 회차도 합친 작품으로 들어옴. 표지는 비공개 버킷 `covers`(`{uid}/{work}-{시각}.jpg`, 600×800 JPEG 300KB, `lib/records/cover.ts`가 서명 주소를 한 번에 받음). 작품·컬렉션·전체 삭제·탈퇴 때 파일도 지움. 점검 `supabase/tests/record_details.sql`. 임시 계정으로 표지·별점·지인·합치기 확인 뒤 삭제.
- 3단계 `0026_record_contacts.sql`(실DB 적용됨, 2026-12-17): 기록 탭 [컬렉션 | 함께한 친구 | 통계](`components/records/Insights.tsx`), 친구 상세(친구 화면에서 `/records?friend=`), 지인을 친구·다른 지인에 연결 `records_link_contact`(같은 회차에 이미 있으면 한 줄로 합침), 연말 결산 PNG(`Recap.tsx`), 함께한 친구로 모임 만들기(`lib/records/roomDraft.ts`). 통계 기간은 검색과 같은 `playInPeriod`. 점검 `record_contacts.sql`, `lib/records/insights.test.ts`(jiti). 임시 계정 2개로 친구 상세·통계·결산 저장 확인 뒤 삭제.
- 4단계 `0027_record_social.sql`(실DB 적용됨, 2026-12-17): 기록 탭 [함께한 친구]의 고정 멤버(`record_groups`) · 기록 보내기 · 작품 비교 · 요청함(`components/records/Social.tsx`). 요청·답은 비공개 스키마 `record_private`(`records_send`·`records_requests`·`records_respond`로만). 받는 사람은 지금 친구이고 차단이 없을 때만 보임. 한 명이 빠지면(친구 끊기·차단) 보낸 사람에게 "N명 빠짐", 비교는 종료로 바뀌고 남은 사람에게서도 숨김. 공유는 남은 사람이 그대로 수락 가능. 기록 전체 삭제(`records_delete_all`)는 그룹·요청까지 지움. 점검 `record_social.sql`. 임시 계정 3개로 보내기 → 차단 → 남은 사람 수락 → 요청 종료 확인 뒤 삭제.
- `0029_record_players.sql`(실DB 적용됨, 2026-12-17): 작품 인원 `record_works.players`(1~99, "4인 머미"). [표지 · 감상 편집]과 직접 기록 추가에서 별점 위 `records/PlayersPicker.tsx`(1~6인 칩 + 직접 입력), 카드(회색 "4인" 배지)·목록 줄·작품 상세에 보임. 작품을 합칠 때 다른 감상 칸처럼 한쪽 값을 가져오고, 둘 다 다르면 충돌(`records_regroup`). 임시 계정으로 카드·목록·상세·직접 입력 8인 저장 확인 뒤 삭제.
- 표지 비율 4:3 가로(2026-12-17): 올릴 때 800×600으로 자름(`lib/records/cover.ts`), 기본 표지·카드·스켈레톤 `aspect-[4/3]`, 작품 상세는 모바일에서 표지를 위에 가로 꽉. 예전에 올린 3:4 표지는 가운데가 잘려 보임(다시 올리면 4:3).
- `0030_record_play_minutes.sql`(실DB 적용됨, 2026-12-17): 회차 플레이 시간 직접 입력 `record_plays.play_minutes`(분). 시작~끝 시간이 있는 회차(일정에서 자동으로 들어온 것 포함)는 그 시간이 우선이고, 시간이 없을 때만 회차 시트·직접 기록 추가의 `records/DurationInput.tsx`(시간 + 분) 값을 씀. 계산은 `types.ts` `playMinutes` 하나로(목록·상세·통계). 카드 표지 왼쪽 아래에 별점 · 총 플레이 시간. 일정 제목은 30자까지(`EventEditor`, DB는 40자).
- `0031_record_contact_rename.sql`(실DB 적용됨, 2026-12-17): 지인 이름 바꾸기 `records_rename_contact`(모든 회차·고정 멤버). 기록 탭 [함께한 친구] → 지인 → 머리 아래 카드에 [이름 바꾸기] · [가입한 친구로 바꾸기](예전 "지인 병합" 접기 칸을 대신함, 확인은 `Modal`). 친구로 바꾸기는 기존 `records_link_contact`(역할 유지, 같은 회차에 이미 있으면 한 줄로). 친구가 아니면 목록에 안 나오므로 가입 → 친구 맺기 → 바꾸기 순서. 임시 계정 2개로 3회차·고정 멤버 바뀜 확인 뒤 삭제.
- 함께한 친구 화면 정리(마이그레이션 없음, 2026-12-17): 목록은 검색 + [필터](기간·컬렉션·역할·확인 전 포함을 시트 하나로) + 정렬 칩 + ⋯(고정 멤버 · 기록 보내기 · 작품 비교 · 요청함) + 사람 목록 카드. 큰 버튼 4개와 셀렉트 묶음은 없앰. 받은 요청이 있을 때만 라임 띠. 사람 상세는 머리(⋯에 이름 바꾸기·친구로 바꾸기) → 요약 3칸 → 함께한 작품 목록. 기록 보내기 뒤 토스트에 요청 id(uuid)가 나오던 것을 고치고 서버 오류 코드를 한국어로 바꿈(`Social.tsx` `errorText`).
- 일정 편집(H-02, 2026-12-17): 시간 빠른 선택에 4시간 · 하루 종일(00:00~24:00, 끝 칸은 "24:00"으로 보임). 반복은 [안 함 | 요일마다(+ 종료일) | 직접 설정]. 직접 설정(새 일정만)은 아래 달력에서 여러 날을 골라(달은 제목 휠·화살표) 날마다 한 번짜리 일정으로 저장하고, 모두 첫 일정의 `series_id`를 같이 씀(나의 기록에서 한 작품, `lib/data.ts` `createEvents`). 잠깐 있던 "날짜 기간 두 칸"은 없앰(그때 만든 일정은 요일마다 7일 + 종료일로 보임).
- 기획 누락 보완(마이그레이션 없음, 2026-12-17): 일정 추가 때 비슷한 작품이 있으면 [회차 추가]/[새 작품으로 등록] 고르기(회차 추가는 새 일정 묶음을 `record_work_series`에 연결, `lib/data.ts` createEvent), 카드에 함께한 사람 얼굴 2개 + "+N"(친구 목록은 `People.tsx` `useFriends`가 1분 캐시), 목록 줄에 역할·인원, 감상을 쓰면 확인 전 회차도 참여로 바꾸기(체크, 기본 켬), 확정 모임 회차에서 모임 멤버 참석 확인(친구가 아니면 지인으로 넣음), 캠페인별 묶음과 캠페인 안 회차 번호, 결산 카드 플레이 메이트(기본 "1위 친구", 이름·사진은 켤 때만), 작품 비교 최대 10개 한 번에(작품마다 요청 하나), 전체 삭제 안내에 고정 멤버·요청 포함. 임시 계정 2개로 확인 뒤 삭제.

**알아 둘 것**
- 모임방 가능한 시간: 처음 들어오면 `useRoomData`가 루틴(없으면 하루 종일)으로 `availability`를 채우고 `room_members.prefilled=true`. 고칠 때는 내 줄을 칸 지도(SlotMap)로 바꿔 통째로 다시 씀(`saveMyAvail`). 계산(`computeRoom`)은 "가능한 시간 − 내 일정"이라 일정이 겹쳐 있어도 됨.
- 방을 만든 직후 친구 불러오기 시트는 sessionStorage `moa:invite-after-create`로 띄움.
- `(main)` 아래 페이지는 `export const instant = false`. SessionGate가 로그인 확인 뒤에 화면을 그려서 Next 16의 즉시 이동 검사가 오류를 냄(`node_modules/next/dist/docs/messages/instant-unrendered-segment.md`).
- 루틴을 바꾸면 기입 안 한 방은 바로, 기입한 방은 묻고 오늘 이후 날만 루틴으로 다시 채움(`MeView.applyRoutine`).
- 알림 설정 키(`user_settings.notify`, 끈 것만 false): confirm, reminder, all_submitted, change, submit_reminder, room_invite, room_news, friend_request.

**웹 푸시 (코드 완료, 키 설정 필요)**
- `public/sw.js`(알림 띄우기·누르면 이동), `lib/push.ts`(권한 → 구독 저장), `app/api/push/route.ts`(DB `dispatch_push`가 부름, 끈 종류는 안 보냄).
- 켜려면: `npx web-push generate-vapid-keys`로 키를 만들고 Vercel 환경 변수에 `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PUSH_SECRET`(아무 긴 문자열)을 넣은 뒤, DB에 `insert into app_config values ('push_url','https://배포주소/api/push'), ('push_secret','같은 문자열');`. 키가 없으면 푸시 없이 알림창만 씀.

**배포 상태 (2026-12-17 확인)**
- Vercel 프로젝트 `innu4/moa`가 GitHub와 연결돼 있어 `main`에 합치면 자동 배포됨. 운영 주소 https://moa-nine-mu.vercel.app (`main` 072daf1 배포 성공).
- 배포본은 서울 Supabase(`swehymokttayaptwyuwd`)를 씀. `/api/keepalive` → `{"ok":true,"auth":200,"db":200}`. `/login`·`/manifest.webmanifest`·`/sw.js`·`/robots.txt` 200.
- 웹 푸시: Vercel 키가 들어가 있고 DB `app_config`에 `push_url`(위 주소 `/api/push`)·`push_secret`이 있음. `net._http_response`에 `/api/push` 200 응답이 쌓임.
- 카카오 로그인은 쓰지 않으므로(코드에 `signInWithOAuth` 없음) Kakao provider·`/auth/callback` Redirect URL 설정은 필요 없음.
- 유출 비밀번호 검사는 Supabase 유료 플랜 기능이고, 가입이 `phone_signup` RPC라 어차피 거치지 않음.

**남은 일**
1. 실제 폰에서 바텀시트 손잡이·앱 설치(PWA)·푸시(내 정보 [테스트 알림 보내기]) 확인. 로고가 바뀌면 `public/icons/` PNG를 다시 만듦.
2. (선택) Vercel 환경 변수 `CRON_SECRET`: 지금은 비어 있어 `/api/keepalive`를 누구나 부를 수 있음(읽기 전용이라 큰 문제는 없음).

**운영 (무료 플랜 대비)**
- 7일 무사용 정지 막기: **Vercel Cron**(`vercel.json`)이 매일 12:21(KST) `app/api/keepalive`를 불러 Supabase 인증 서버와 DB(`nickname_available`)를 한 번씩 부름. GitHub 예약 실행과 달리 60일 제한이 없어 이쪽이 주 장치. Vercel 환경 변수 `CRON_SECRET`(아무 긴 문자열)을 넣으면 Vercel만 부를 수 있음(없어도 동작). Vercel 대시보드 Settings > Cron Jobs에서 실행 기록을 봄.
- `.github/workflows/db-keepalive-backup.yml`: 예비로 매일 Supabase API를 한 번 부르고, 매주 월 03:43(KST) DB(`public`, `auth`, `guest_private`, `record_private`)를 `pg_dump`로 내보내 **암호화(gpg AES256)** 해서 Actions 아티팩트로 90일 보관. 이어서 올린 파일을 다시 받아 풀고 버려질 Postgres에 복구해 운영과 비교함(`supabase/backup/`). 저장소가 공개라 암호화 필수, 로그에는 표 이름과 결과만.
- 백업을 켜려면 GitHub 저장소 Settings > Secrets and variables > Actions에 `SUPABASE_DB_URL`(Supabase 대시보드 Connect > **Session pooler** 연결 문자열, 비밀번호 포함), `BACKUP_PASSPHRASE`(긴 아무 문자열, 따로 보관) 두 개를 넣음. 없으면 백업 작업이 실패로 표시됨(깨우기 작업은 그대로). Actions 탭에서 [Run workflow]로 바로 한 번 돌려 볼 수 있음.
- 2026-12-28에 비밀값을 넣어 첫 운영 백업이 만들어졌고 복구까지 확인함. 상태 확인법, 빠지는 것(사진 파일), 복구 순서와 로컬 연습은 `docs/운영-백업복구.md`.
- 공개 저장소는 60일 동안 커밋이 없으면 GitHub가 예약 실행을 끔(깨우기는 Vercel Cron이 하니 백업만 멈춤). GitHub가 메일로 알려 주면 Actions 탭에서 다시 켬.
- `supabase/migrations/0022_cron_log_cleanup.sql`: pg_cron `moa-cron-log-cleanup`이 매일 7일 지난 `cron.job_run_details`를 지움(5분마다 도는 `moa-jobs` 기록이 쌓이지 않게).
- `supabase/migrations/0016_categories.sql`: 일정 카테고리(`categories`, 내 것만). `events.category_id`, 트리거가 카테고리 색을 `events.color`에 복사(카테고리 없으면 보낸 색 그대로). 예전 일정 색은 색 이름 카테고리("빨강" 등)로 옮김. 화면은 `lib/categories.ts`, `calendar/CategorySheet.tsx`, 홈 꽃 캘린더 `calendar/Flower.tsx`, 헤더 ⋯(카테고리 관리 · 루틴 관리 → `/me?routine=1`).
- `supabase/migrations/0017_default_category_name.sql`: `user_settings.default_category_name`(카테고리 없는 일정 "기본"의 이름, null이면 "기본"). 화면은 `useDefaultCategoryName()`.
- `supabase/migrations/0019_register_step.sql`: 들어오기와 등록 분리. `join_by_code`·`invite_friends`는 채우지 않음, `register_room`이 `_prefill_member` + 알림, `room_busy`는 등록한 사람(과 나) 것만, `_room_filled`·`run_jobs`는 `submitted_at` 기준. 화면 `room/RoomRegister.tsx`.
- `supabase/migrations/0020_todos.sql`: 할 일(`todos`: 제목 40자, 날짜, 카테고리, 메모, 반복 daily/weekdays/weekly, `repeat_until`, `skips`) + 체크 기록(`todo_checks`, (할 일, 날짜)). 나만 봄(RLS). 화면은 탭 없이 홈 그날 칸 `[시간표 | 할 일]`(`home/TodoList.tsx`, `TodoEditor.tsx`, `lib/todos.ts` `TodoBook`), 다가오는 모임 아래 "오늘 할 일", 꽃 오른쪽 위 남은 수 알약. 시안 `T-01`(브랜치 `claude/project-thread-jmtmcy`)의 별도 탭안은 쓰는 사람이 많아지면 다시 봄.
- 홈 개편(계획 문서 2단계): 모바일 홈은 바텀시트 없이 캘린더 → 24시간 안 모임 카드 → 그날 `[일정 N | 할 일 N]` 목록(`home/DayList.tsx`), 시간표는 전체 화면 칸 `home/DayPanel.tsx`(history 한 칸, 뒤로 가기로 닫힘). PC는 그대로 나란히. 꽃 위 할 일은 점. 오늘 할 일 카드는 없앰.
- `supabase/migrations/0021_untimed_events.sql`: 시간 없는 일정 `events.all_day`·`blocks_day`. 시간 칸은 0~24시로 채움(예전 앱 호환). `segmentsOn`은 건너뛰고 `untimedOn`으로 따로, `busyMap`·`room_busy`는 `blocks_day`인 것만 막음. 친구 시간표에는 아직 안 보임.
- 웹 푸시 점검: 내 정보 [테스트 알림 보내기](`/api/push/test`, 로그인 토큰으로 내 기기에만). 보내기 실패 이유는 `/api/push` 응답 `errors`(DB `net._http_response`에서 볼 수 있음)와 Vercel 로그에 남음. 403(키 안 맞음)·404·410이면 구독을 지우고, 앱이 다시 열릴 때 지금 키로 다시 구독함(`lib/push.ts` `syncPush`).
- `supabase/migrations/0018_event_memo.sql`: `events.memo`(200자, 나만 봄. `friend_calendar`·`room_busy`는 정해 둔 칸만 돌려줘서 안 나감).
- `supabase/migrations/0015_auto_join.sql` (등록 없는 흐름): 들어올 때 서버 `_prefill_member`가 루틴(없으면 하루 종일, 플레이 시간만큼 늘림)으로 availability를 채우고 `submitted_at`을 넣음. `room_members.seen_at`(방을 처음 연 때, 없으면 "확인 전"), `rooms.pref_start/pref_end`(선호 시작 시간대, 분, 1440 넘으면 자정 넘김, null이면 상관없음). 총원이 차면 `_room_filled`가 `all_submitted` 알림. 2일 미기입 알림은 없앰. 후보 계산은 `lib/room.ts` `computeRoom`(임시 후보 포함, `complete`일 때만 확정).
- `supabase/migrations/0014_perf.sql`: 보안 규칙의 `auth.uid()`를 `(select auth.uid())`로, 연결 키 12개에 인덱스.
- `app/robots.txt`: 검색엔진에는 `/login`만 열고 나머지(초대 링크, 개인 화면)는 막음. `proxy.ts`에서 로그인 검사 제외.

**테스트**
- 계정 전환·초대 링크·로그인/로그아웃·운영자 화면 브라우저 테스트(가짜 서버, 운영에 접속하지 않음): `bash tests/session-browser.sh`. `.next`를 가짜 주소로 다시 빌드하니 끝나면 `npm run build`. 규칙만 보는 테스트는 `lib/sessionStore.test.ts`
- 백업 복구 연습(로컬 가짜 데이터): `bash supabase/tests/run-local.sh && bash supabase/tests/restore-drill.sh && bash supabase/tests/backup.sh`
- 테스트 계정 로그인 칸은 없앰. beta1~3@moa.test 계정은 DB에만 남아 있고, 닉네임이 있으면 닉네임으로 로그인됨. beta1=이누#3090, beta2=하루#0420, beta3=민지#7777. 확인용 방 "토요일 롤 내전"이 있음.
- 클라우드 컨테이너에서는 `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt npx next dev` 로 띄워야 서버에서 Supabase에 닿음.
- 전체 회귀(2026-12-17): SQL 점검 6개(0001~0027 새 DB), `insights`·`search` 테스트, tsc·lint·build 통과. 임시 계정 2개로 일정 추가·고치기, 친구 요청·수락, 모임 만들기 → 링크 참여 → 등록 → 후보 → 확정 → 알림 → 변경 요청 → 다시 협의, 할 일 추가·체크, 내 정보, 기록 켜기, PC(1280) 7개 화면을 확인하고 계정·방을 지움.
- 클라이언트에서 내 id는 `myId()`(`lib/supabase/client.ts`, 저장된 세션에서 읽음)로 얻음. `auth.getUser()`는 요청마다 인증 서버를 불러(약 1초) 저장 뒤 목록이 늦게 바뀌었음(일정 저장 → 보이기 3.9초 → 1.3초). 로그인 확인은 앱을 열 때 `session.tsx` refresh가 getUser로 한 번 함.
- 로그인 직후 SessionGate가 아직 로그인 전으로 보고 `/login?next=/`로 한 번 되돌리던 것을 고침(LoginView가 `session.refresh()`를 기다린 뒤 이동).
- `0035_update_room.sql`(실DB 적용됨, 2026-12-17): 방장 ⋯ > [모임방 편집](`RoomView.tsx` `EditRoomSheet`)에서 이름(비우면 작품명)·총원(2~20)을 바꿈. `update_room`은 방장·끝나지 않은 방만, 총원은 지금 멤버 + 게스트보다 못 줄임, 최소 인원이 새 총원 이상이면 "전원"으로, 총원이 바뀌면 `_room_filled`로 후보 알림을 다시 봄.
- `0036_room_date_only.sql`(실DB 적용됨, 2026-12-23): 추천을 날짜만으로 볼지 `rooms.use_time`(기본 true), `create_room`에 `p_use_time`, `set_room_time`(방장, 확정 전). 끄더라도 플레이 시간·선호 시간대·멤버 시간은 남아 있어 다시 켜면 그대로 계산. 날짜 계산은 `lib/room.ts` `freeMaps`: 일정 빼고 조금이라도 비면 되는 날, 전날 밤에서 넘어온 새벽은 빼고(`dawnEnd`), **고치는 화면은 지금 보는 토글을 따름**(이누 결정, 2026-12-23, `room/RoomTalk.tsx`): 켜면 시간표(`RoomInput`), 끄면 날짜를 넣을지 뺄지만(`RoomDates`·`DayPicker`). 처음 제출은 방 설정을 따름. 내 일정이 있는 날·시간을 되는 걸로 바꾸면 먼저 묻고, 넣기로 하면 `kind='start'` 0~24시 줄을 같이 넣어 그날 내 일정·종일 불가능을 이 방에서만 무시함(`isAllDayOk`, 홈 캘린더는 그대로. 그 뒤에 넣은 일정도 무시되니 다시 정하면 풀림). 끈 화면에서 그렇게 바꾼 날은 원래 시간과 함께 localStorage `moa:kept-days:<방>:<나>`에 두고, 시간 포함으로 볼 때 유지할지 한 번 물음(`dayMap.ts`, 다른 기기에서는 묻지 않고 유지). 날짜만 볼 때도 날짜 창에는 시작할 수 있는 시간이 나오고, 방장은 시작 시간을 골라 확정하거나(`set_room_time` 뒤 `confirm_room`) [시간 없이 날짜만 확정]을 고름. 시간 없이 확정하면 `all_day`+`blocks_day` 일정, 알림은 당일 9시(`data.date_only`). (화면은 "모임방 개편"에서 바뀜) 점검 `supabase/tests/room_date_only.sql`, `lib/room.test.ts`.
- `0036b_existing_rooms_date_only.sql`: 이미 만든 협의 중인 방을 날짜만으로 바꿈(확정·끝난 방은 그대로). 실DB에서 2026-12-23에 한 번 실행함(6개). 다시 실행하지 않음.
- 홈 일정 표시(마이그레이션 없음, 2026-12-23): 종일 불가능인 날도 일정·확정 모임을 꽃(점선 꽃 안 작은 꽃)·시간표·개수에 그대로 보임. 주 보기는 시간 없는 일정도 보이고 확정 모임은 "+N"으로 접지 않음(`lib/schedule.ts` `weekCellItems`). 주를 넘기면 월 보기의 달도 같이 바뀜(`HomeView.tsx` `goToDay`).
- **홈 개편** (`0037_avail_days.sql`, `0038_period_events.sql`. **실DB 적용은 따로 승인받은 뒤**, 적용 순서: 0037 → 0038 → 코드 배포 → 며칠 뒤 옛 화면 저장 막기). 되돌리기는 `supabase/rollback/`(0038 먼저). 점검은 `bash supabase/tests/run-local.sh`(로컬 Postgres 16, 운영 DB에 접속하지 않음)
  - 홈 위 두 탭 [내 일정 | 모임 가능일]. 모임 가능일 화면은 `components/avail/*`, 계산은 `lib/avail.ts`(서버 `_home_day`와 같은 순서: 방식별로 직접 정한 날 → `day_offs`(두 방식 모두 불가능) → 평소 플레이 가능 시간 → 아직 안 정함), 저장은 `lib/availApi.ts` RPC로만.
  - 온라인·오프라인은 따로: `user_settings.routine`(온라인, 예전 루틴 그대로)·`routine_offline`, `rooms.meet_mode`(예전 방은 null = 미정, 온라인 값으로 계산). 온라인 값을 오프라인에 저절로 복사·제출하지 않음.
  - 응답 보호: `room_members.linked_at`이 null이면(개편 전 응답 전부) 홈을 바꿔도 그대로. 홈에서 [골라서 반영]하거나 방 [내 응답]에서 되돌릴 때만 바뀜. 방에서 고친 날은 `response_days.pinned`.
  - 개인 일정 자동 반영 `user_settings.apply_events`(기본 켬, 온·오프라인 공통). 확정 모임은 늘 빠짐.
  - 기간 일정은 원본 한 줄, `events.period_end_min`(시작 날짜 0시부터 끝까지의 분. 24시간 안이면 null로 예전 형식). 반복은 안 됨. `day_offs`·`avail_days`를 만들지 않음.
  - **달력 표시용과 시간 점유용 목록은 따로**(`lib/schedule.ts`): 색·개수는 `marksOn`(시간이 있는 일정은 시작 날짜에만, 시간 없는 기간은 전체 + `periodLines` 연결선), 시간표·충돌은 `segmentsOn`·`occupiedOn`·`busyMap`(실제 시간 그대로).
  - 옛 화면이 응답을 통째로 다시 쓰는 것은 `app_config`의 `block_old_writes`를 넣으면 막힘(기본은 안 막음).
- **모임방 개편** (`0039_room_response.sql`, 0037·0038 다음. 실DB 적용됨 2026-12-23, 앞뒤 데이터 해시 같음. 되돌리기 `supabase/rollback/0039.sql`). 예전 R-03(시간표 입력)·R-04(후보)·등록 화면은 없앰
  - 모바일: 상세 → 달력 보기 / 날짜 상세(시트) / 내 응답 수정 / 모임 설정(`usePage.ts`, history 한 칸씩). PC: 왼쪽 달력, 오른쪽 추천, 아래 고른 날. 주요 버튼은 상황마다 하나(`RoomFlow` `main`).
  - 내 응답 수정은 방식(날짜만 / 날짜와 시간)과 상관없이 같은 화면: 그날 되는 시간과 어디서 온 시간인지(`sourceText`), [가능 · 시간 지정 · 불가능], [이날 내 일정 추가](홈 일정 편집 시트). [홈 기준으로 되돌리기]는 글자 버튼. 저장할 때 홈 모임 가능일과 달라지는 날이 있으면(`homeDiff`) [이 모임에만 저장 / 홈에도 반영]을 묻고(`HomeAsk.tsx`, 날짜 상세의 [이 날짜 불가]도), 홈에 넣으면 함께 바뀌는 다른 모임 이름을 보여줌. 이누 요청 2026-12-23. 추천의 [날짜별 | 시간별]은 모두에게 보이고 보는 화면만 바꿈. 저장은 바꾼 날만 `save_room_response`(한 번에 전부, `room_members.response_rev`가 다르면 P0409 → 안내 뒤 다시 저장). 바꾸는 중인 값은 `lib/roomDays.ts`의 Draft.
  - 예전 응답은 그대로 씀. [홈 가능일과 연결하기](`link_room_home`)를 눌러야 바뀌고 `undo_link`로 되돌림.
  - `room_busy`는 다른 멤버의 일정을 낸 가능 시간과 겹치는 부분만, 제목·반복·종류 없이 돌려줌. 추천 결과는 같음(무작위 60방으로 비교).
  - 확정: 서버도 모두 응답했는지 확인. 총원이 덜 차도 들어온 사람(둘 이상)이 모두 응답했으면 추천 일정으로 확정됨(`0042_confirm_short.sql`, 이누 요청 2026-12-23, 화면은 `calc.ready`). 이때 주 버튼은 [멤버 초대] 그대로이고 추천의 날짜를 눌러 확정하며, 확정 창에 인원이 덜 찼다는 안내가 나옴. 확정한 뒤에도 회원은 링크로 들어올 수 있지만(`join_by_code`는 확정 여부를 안 봄) 캘린더에 모임이 안 들어가고, 게스트는 새로 못 들어옴. [시간은 나중에 정하기]는 날짜만 확정. 확정 취소와 다시 협의는 [다시 조율하기] 하나.
  - 방장 [날짜를 직접 정해서 확정하기](`DirectConfirm.tsx`, `confirm_room(p_direct)`): 추천에 없는 날, 조율 기간 밖(오늘부터 1년), 아직 모두 응답하지 않은 때도 확정. 참여자가 둘 이상일 때만. 멤버가 말로 정한 약속을 자기 일정에 먼저 넣어 추천에서 빠진 경우 때문에 만듦. 멤버가 직접 넣은 일정은 지우지 않음.
  - 멤버별 가능 시간(2026-12-23): 함께 되는 시간을 위에 글자로 먼저 보이고 띠에서도 그 구간만 `navy`. 계산은 `lib/roomDays.ts` `mostOverlap`(화면용, 추천·확정과 무관). 시간별 보기에서는 전날 밤에서 이어진 새벽도 띠에 넣음(추천이 새벽 시작을 치는 것과 맞춤).
  - 응답 요청 `ask_response`는 방장이 같은 멤버에게 하루 한 번. 최소 인원·날짜 범위는 만든 뒤 못 바꿈(보기만).
  - 게스트에게는 회원 id 대신 별칭만 감(`app/api/guest/route.ts`).
  - 다음에: 되는 날이 없을 때 특정 멤버에게 다시 묻는 "일정 재확인 요청"(0040)은 따로.
- **확정 모임을 내 카테고리 색으로**(마이그레이션 없음, 이누 요청 2026-12-24): 사람마다 모임에 쓸 카테고리를 고르고(`room_members.category_id`, 기록에 쓰던 값 그대로), `lib/data.ts` `fetchMyEvents`가 그 색을 확정 모임에 붙임(`withMeetingCategories`). `events` 줄은 바꾸지 않음. 고르는 곳은 홈 모임 카드, 확정된 모임방, 조율 중 [모임 설정](`records/MeetingCategory.tsx`). 고르지 않으면 남색(`isNavyMeeting`). 모임방이 삭제되면 다시 남색.
- **오프라인 플레이 가능 시간 등록 안내**(마이그레이션 없음, 2026-12-23): 조율 중인 오프라인 모임방을 열 때 `routine_offline`이 없으면 창으로 물음(`RoomView.tsx` `offlineAsk`, 새로 들어온 사람·이미 있는 사람 공통, 이미 낸 응답은 그대로). [나중에]·바깥·Esc는 이번에 연 동안만 닫히고 계정에 아무것도 남기지 않음(다시 들어오면 또 물음). [다시 보지 않기]를 골랐을 때만 `user_settings.notify.offline_routine=false`로 남아 모든 방·기기에서 다시 묻지 않음(2026-12-24에 바꿈. 그 전에 [괜찮아요]로 꺼진 계정은 그대로 둠). 방식 미정 방에서는 안 뜨고, 방장이 오프라인으로 정하면 뜸. 알림·푸시 종류 `offline_routine`은 자동으로 보내는 곳이 없고 필요할 때 `notify()`로 직접 넣음.
- **루틴 = 평소 플레이 가능 시간** (`0041_routine_active.sql`, 실DB 적용됨 2026-12-23, 앞뒤 데이터 해시 같음. 되돌리기 `supabase/rollback/0041.sql`): 이누 결정 2026-12-23. 새로 저장한 루틴은 줄마다 `active: true`가 붙고 그 시간 안에서만 계산(14~22시 + 8시간 = 14시 시작만). 표시가 없는 예전 값은 지우거나 바꾸지 않고, 본인이 평소 플레이 가능 시간 창에서 다시 저장할 때까지 예전처럼 플레이타임만큼 늘림(`lib/avail.ts` `startOnly`, 서버 `_home_day`). 하루 종일(0~24시)은 그날 언제 시작해도 됨.
- 방장 안내(틀 `common/Guide.tsx`, 글 `room/guideSteps.ts`, 마이그레이션 없음, 2026-12-23): 조율 중인 자기 방을 방장이 처음 열 때(새 방은 친구 불러오기 시트를 닫은 뒤) 진행 방식 · 추천 일정 · 확정 3단계를 한 번만 보여 줌. 끝내거나 [건너뛰기]하면 `user_settings.notify.host_guide=false`로 남아 모든 기기에서 다시 안 뜸. 밝게 비출 곳은 `data-guide`(mode · recs · main). 떠 있는 동안 `RoomView`의 다른 묻는 창은 `guiding`으로 기다림.
- 홈 확정 안내(마이그레이션 없음, 이누가 고름 2026-12-28): 다 찬 방 4개가 확정되지 않고 방장이 "후보가 나왔어요" 알림을 읽지 않은 것이 이용 분석에서 나와 만듦. `home/ConfirmCard.tsx`, 조건은 `lib/roomCare.ts` `toConfirm`(그 알림과 같이 정원이 차고 모두 응답했을 때, 날짜 범위가 지나면 안 보임). [나중에]는 이 기기에서 그 방만 3일 숨김(localStorage `moa:confirm-later:<나>`). 자리가 남은 방은 초대 중일 수 있어 넣지 않음.
- 처음 안내(마이그레이션 없음, 이누 요청 2026-12-28): 방장 안내와 같은 틀로 저마다 한 번만. **홈**(`HomeView.tsx` `HOME_STEPS`, `user_settings.notify.home_guide=false`)은 회원이 홈에 처음 올 때(예전 회원도 한 번), **모임방 참여자**(`member_guide`)는 조율 중인 방을 방장이 아닌 회원이 처음 열 때, **게스트**는 계정이 없어 이 기기 localStorage `moa:guest-guide`에 남김. 게스트는 코드를 받은 뒤 모임방에서 안내를 보고, 마지막 [되는 날 고르기]가 바로 고르는 화면을 엶. 안내의 글은 화면의 버튼 이름을 그대로 쓰니 버튼 이름을 바꾸면 함께 고침.
- 진행 방식 필수(이누 요청 2026-12-23, 마이그레이션 없음): 모임 만들기에서 온라인/오프라인을 골라야 만들 수 있고, 버튼 옆에 아직 안 정한 필수 항목을 보여 줌. 화면에서만 막고 서버 `create_room`은 `p_meet_mode` null을 그대로 받음. 이미 있는 미정 방은 그대로 두고 방장에게만 방 맨 위에 안내 카드(`RoomFlow.tsx` `modeCard`).
- **2.0 1차: 헷갈림 줄이기**(마이그레이션 없음, 2026-12-24, 요구사항은 `docs/moa-2.0/phase-1.md`)
  - 인원 문구는 `lib/room.ts` `peopleText` 하나로: 참여 = 들어온 사람/정원, 응답 = 낸 사람/**들어온 사람**. 빈자리는 응답 대기로 세지 않음(`waitingOf`).
  - 최종 확정 창은 "19:00~22:00 · 시간 변경"으로 시작하고 [시간 변경]을 눌러야 시작 시간 칩이 펼쳐짐(되는 시간이 없으면 처음부터 펼침). 확정은 처리 중에 다시 눌러도 한 번만 보냄(`RoomFlow.tsx` `confirming`).
  - 실패 기록은 `lib/report.ts` `reportFail(화면, 동작, 오류)`: 브라우저·서버 콘솔에 `[moa] room confirm network`처럼 정해진 말만 남김. 오류 원문·주소·초대 코드·id·제목은 넣지 않음. 모아 보는 곳은 아직 없음.
  - **로그인 정보는 `lib/sessionStore.ts`**(화면은 `lib/session.tsx`): 담긴 정보는 늘 한 사람 것이고, 저장된 로그인의 id가 달라지면 새 정보를 읽기 전에 먼저 비움(프로필·설정·알림 수·친구 요청 수 + 카테고리·기록·표지 주소 캐시). 요청마다 순번을 받아 늦게 끝난 앞사람 것은 버림. 같은 사람의 통신 실패는 보던 화면을 그대로 두고, 화면으로 돌아오거나 인터넷이 돌아오면 다시 읽음.
  - 회원·비회원 판단은 `sessionStatus()` 하나로(`loading | failed | guest | member`). `!session.user`만 보고 비회원으로 여기지 않음. `failed`면 `layout/SessionFailed.tsx`(초대 링크·로그인·가입 단계·앱 화면 공통). 화면들은 회원 id를 `key`로 써서 계정이 바뀌면 목록·입력도 새로 시작.
  - 로그아웃은 서버에 닿지 못해도 이 기기에서는 꼭 됨(`lib/auth.ts` `signOut`). 이때 이 기기의 푸시 등록도 풀고(`lib/push.ts` `dropPush`, 다른 기기는 그대로), 예전에 앞사람 등록이 남은 기기는 다음 로그인 때 새 주소로 다시 등록함(`syncPush`).
  - 고친 조용한 실패: 토스트가 시트·팝업 뒤에 가려지던 것(z-90), 게스트 저장이 다른 요청과 겹치면 실패해도 성공으로 보이던 것, 내 정보를 못 불러오면 가입 화면으로 보내던 것, 할 일을 못 불러오면 빈 목록으로 보이던 것.
- **2.0 2차: 도움말**(마이그레이션 없음, 2026-12-24, 설계 `docs/moa-2.0/phase-2/plan.md`, 계획 `implementation.md`): ⋯ > [도움말] `/help`(`/help#days`처럼 열면 그 항목이 펼쳐짐), 화면 안 버튼 `help/HelpButton.tsx`(모임 가능일 · 모임방 상세 · 내 응답 수정 · 기록). 글은 `lib/guide.ts`에 있고 실제 버튼 이름을 그대로 쓰니, **화면의 버튼 이름을 바꾸면 여기도 고침**. 게스트에게는 안 보임. 홈은 `/?avail=1`(모임 가능일)·`/?avail=0`(내 일정)으로 탭을 골라 열 수 있음.
- **2.0 2차: 운영자 기반**(`0043_ops_base.sql`, 2026-12-24. **실DB 적용 전**: 백업과 시험 복구 뒤 따로 승인받고 적용, 되돌리기 `supabase/rollback/0043.sql`). 쓰는 법은 `docs/moa-2.0/phase-2/ops.md`
  - 서비스 운영자(`app_admins`, owner · viewer)는 방장과 별개. 명단은 DB에서만 바꿈. 모든 `admin_*` 함수는 첫 줄에서 `_admin()`으로 명단과 2단계 인증(aal2)을 확인하고, 새 표는 아무에게도 권한이 없음. 점검 `supabase/tests/ops_access.sql`이 `admin_` 이름의 함수를 DB에서 찾아 모두 확인하니 **새 운영자 함수는 이름을 `admin_`으로 시작**하고, viewer도 되는 함수와 새 표는 그 파일의 목록에 더함.
  - `/admin`(`components/admin/*`)은 화면마다 `AdminPage`로 감쌈.  계정이 바뀌면 `SameUser`가 가리는데, 기준은 서버가 확인한 사람(`uid`). 운영자가 아니거나 DB에 함수가 없으면 없는 페이지(`app/not-found.tsx`)와 같음.
  - 기능 공개 `lib/features.ts`(`useFeatures().on("news")`): 앱을 열 때와 돌아올 때 `my_features`를 10분에 한 번 물음. 못 읽으면 꺼진 것으로 보고 조용히 넘어감. 기능 이름은 그 기능의 마이그레이션이 넣음.
- **2.0 2차: 의견 보내기**(`0044_feedback.sql`, 2026-12-24. **실DB 적용 전**, 0043 다음에 적용, 되돌리기 `supabase/rollback/0044.sql`): 회원은 ⋯ > [의견 보내기] `/feedback`(기능 `feedback`이 켜졌을 때만), 운영자는 `/admin/feedback`에서 상태 · 같은 의견 묶기 · 답변.
  - 하루 5개(한국 날짜), 1분 안에 같은 내용은 한 번만 받음. 표는 함수로만 읽고 쓰고, `admin_feedback`은 보낸 사람을 돌려주지 않음. 첫 답변만 알림 `feedback_reply`(본문 없음). 완료 1년 뒤·탈퇴 때 지움.
  - 이름·글자 수·쓰던 내용은 `lib/feedback.ts`. 쓰던 내용은 이 탭의 sessionStorage에 회원 id와 함께 두고, 보내거나 계정이 바뀌면 지움. 보던 화면은 주소에 방 id가 들어가지 않게 정해진 이름(`?from=room`)으로만 넘김.
  - 점검 `supabase/tests/feedback.sql`, 브라우저 `tests/phase2-browser.mjs`(가짜 서버).
- **2.0 2차: 새 소식**(`0045_news.sql`, 2026-12-24. **실DB 적용 전**, 0044 다음에 적용, 되돌리기 `supabase/rollback/0045.sql`): 회원은 ⋯ > [새 소식] `/news`(기능 `news`가 켜졌을 때만), 운영자는 `/admin/news`에서 쓰고 미리 보고 게시. 알림창·푸시·팝업에는 넣지 않음.
  - 안 읽은 수는 `my_features()`의 `news`(0043 함수를 바꿈). 읽은 때는 `user_settings.news_seen_at`(기본값이 적용한 때·가입한 때라 예전 소식은 새 글이 아님). 목록을 열면 **본 데까지만** 읽음(`news_seen`). 고친 글은 새 글이 아니고, 내렸다 다시 게시하면 새 글.
  - 본문은 `common/Markdown.tsx`(약관과 같음, HTML은 글자로만). 점검 `supabase/tests/news.sql`, `lib/markdown.test.ts`(`JITI_JSX=1` 필요), 브라우저 `tests/phase2-browser.mjs`.
- **2.0 2차: 이용 통계 수집**(`0046_stats.sql`, 2026-12-24. **실DB 적용 전, 수집은 꺼진 채**, 0045 다음에 적용, 되돌리기 `supabase/rollback/0046.sql`): 켜는 순서는 `docs/moa-2.0/phase-2/ops.md` "이용 통계".
  - 기능 `stats`가 켜졌고 **약관 버전 3에 동의한 회원**(지금은 2라 아무도 없음)과 그 회원이 만든 방만 적음(`_stats_on`). 방문은 `layout/DayPing.tsx`가 하루 한 번 `track_day`, 나머지는 `rooms`·`room_members`·`room_guests` 트리거. **트리거 오류는 삼켜서 서비스를 막지 않음**(`stats_safe.sql`).
  - 제목·이름·메모·작품·초대 코드는 칸이 없음. `stat_*` 표에 칸을 더하면 `stats_collect.sql`이 실패하니 처리방침부터 봄.
  - 밤 00:20 `ops_nightly`가 `stat_daily`에 id 없는 합계를 적음. 줄이 없으면 0이 아니라 "자료 없음".
  - 처음 약관에 동의하면 `/api/guest/signup`이 그 브라우저의 게스트 참여에 "가입으로 이어짐"만 표시. 처리방침 개정안과 정할 것은 `docs/약관/개정안/`.
- **2.0 2차: 운영자 현황과 이용 분석**(`0047_admin_stats.sql`, 2026-12-24. **실DB 적용 전**, 0046 다음에 적용, 되돌리기 `supabase/rollback/0047.sql`): `/admin`(`admin/Dashboard.tsx`)과 `/admin/analysis`(`admin/Analysis.tsx`, `?m=지표`면 펼침). viewer도 봄.
  - 읽기는 `admin_stats(7|30|90)` 하나. 합계만 돌려주고 id·이름이 없음. 자료가 없으면 0이 아니라 null이고 화면은 "자료 없음".
  - 지표 이름·분자·분모·주의 글은 `lib/adminStats.ts` `METRICS`. **계산(0046 `_stats_roll`, 0047)을 바꾸면 이 글도 고침**. 분모가 20 미만이면 퍼센트를 보이지 않음.
- **2.0 모임방 완성도 · 내 그룹 · 결산**(`0048_room_care.sql`, 이누 요청 2026-12-28. 실DB 적용됨 2026-12-28, 앞뒤 데이터 해시 같음. 0043~0047과 상관없음, 되돌리기 `supabase/rollback/0048.sql`). 순서는 DB → 코드 병합. 점검 `supabase/tests/room_care.test.ts`, `lib/{roomCare,calendar,links,notice}.test.ts`, 브라우저 `tests/room-care-browser.mjs`
  - 재조율 요청(`room/Recheck.tsx`, `recheck_requests`): 방장이 날짜 상세에서 **이미 응답한** 어려운 사람에게 그 시간이 되는지 물음. [돼요]일 때만 그 시간을 그 방 응답에 더하고 확정은 하지 않음. 같은 시간은 한 번, 한 사람에게 하루 세 번. 확정·조건 변경 때 남은 요청은 닫힘. 게스트는 알림 없이 링크에서 답함(`guest_recheck`).
  - 모임 안내(`RoomInfoCard.tsx`, `room_info`): 참여자만 보고 방장만 고침. 초대 미리보기에는 안 나옴. 알림은 켤 때만, 내용은 안 넣음.
  - 재조율 요청의 끝: 시간 모임은 시작 시간, 날짜만은 그날 끝(한국 시간). 화면 `recheckDue`(`lib/roomCare.ts`)와 서버 `_recheck_due`가 같은 규칙이니 **함께 고침**.
  - 관련 링크(`room_info.links`, 최대 5개, `room/RoomLinks.tsx`): 주소 확인은 `lib/links.ts`와 DB `_clean_links` 두 곳. 서비스는 정확한 도메인만 알아보고, 서버는 링크를 열지 않음. Webhook 주소는 막음. 확정된 방은 날짜·시간 아래 "모임 바로가기".
  - 공지 공유(`room/ShareRoom.tsx`, 글은 화면과 상관없는 `lib/notice.ts`): 자동 전송 없음. 외부 링크는 켤 때만, 글에 직접 적은 외부 주소는 보내기 전에 한 번 알림(`externalLinks`). 변경 공지의 기존 일정은 `rooms.changed_from`. 규칙과 다음 단계(그룹 링크 · 디스코드)는 `docs/moa-2.0/links-and-notice.md`.
  - 배포 순서와 복구는 `docs/moa-2.0/deploy-0048.md`, 앞뒤 비교는 `supabase/checks/0048_compare.sql`.
  - 확정한 채로 바꾸기 `change_confirmed`(`DirectConfirm`의 `change`): 일정을 지우고 다시 넣지 않고 **고침**(id · 메모 · 카테고리 · 직접 바꾼 제목 · 기록 연결 그대로). 캘린더에 없는 사람에게는 넣지 않음. 알림은 `confirmed` + `data.changed`. 확정 뒤에 들어온 회원은 [내 캘린더에 넣기](`add_my_meeting`).
  - 다음 모임(`NextRoom.tsx`): 고른 값은 sessionStorage 초안(`lib/records/roomDraft.ts`)으로 [모임 만들기]에 넘기고, 초대는 방을 만든 뒤 한 번 더 확인. 친구는 바로 들어오고, 친구가 아닌 옛 멤버는 초대 알림만(`invite_past_members`, 종류 `next_room`). 링크·공지·날짜 범위·응답은 가져오지 않음.
  - 회차: 방장이 지정한 방만 `rooms.series_id`·`episode`. 목록은 내가 들어가 있는 회차만 보임.
  - 내 그룹(`friends/Groups.tsx`, `/friends?tab=groups`): 예전 기록 탭 "고정 멤버"(`record_groups`)를 옮긴 것이라 자료가 같음. 함께한 모임 수는 그룹의 회원이 모두 있던 **끝난** 방 수. 기록 전체 삭제 때 함께 지워짐.
  - 외부 캘린더는 **내보내기만**(`lib/calendar.ts`, `calendar/ExportSheet.tsx`): Google 주소 · `.ics`. 시각은 한국 시각 기준, 반복·기간·자정 넘김·종일 지원. 가져오기와 양방향 동기화는 이누가 미루기로 함.
  - 통계·결산: 숫자는 `lib/records/insights.ts` `digest` 하나로. 온라인·오프라인은 모임방의 진행 방식에서만 알고 나머지는 "미입력". 결산 카드(`Recap.tsx`)는 월간·연간, 4:5·9:16. 친구 이름·사진, 카테고리, 작품 이름은 켜야만 들어감.
- 모임방 주소로 처음 들어올 때 가끔 콘솔에 React 418(hydration)이 남음. 개편 전 코드에서도 같고 화면은 정상. 원인은 아직 안 찾음.
- 홈 [여러 날 선택](마이그레이션 없음, 2026-12-23, 위 홈 개편에서 [모임 가능일] 탭으로 옮김): 달력에서 여러 날을 골라 한 번에 종일 불가능으로 바꾸거나 풂(`home/DayOffPicker.tsx`, `lib/data.ts` `setDayOffs`). [가능으로]는 `day_offs`만 지우고 일정은 그대로. 되돌리기는 이번에 바뀐 날만. 요일로 한꺼번에 고르기는 다음에.
- `0028_revoke_anon_rooms.sql`(실DB 적용됨, 2026-12-17): `create_room`·`register_room`을 로그인한 사람만 부를 수 있게 좁힘. anon이 부를 수 있는 정의자 함수는 로그인·가입·초대 미리보기용 5개만 남음(의도한 것).
- Supabase 보안 점검에 남은 것: 유출 비밀번호 검사(대시보드 Auth 설정)는 꺼져 있음. `pg_net` public 스키마, 정책 없는 표 6개(정의자 함수로만 씀)는 의도한 것.

## 6. 반응형 규칙

- 기준은 Tailwind `md` (768px). **768px 이상은 태블릿 포함 PC 화면**입니다.
- 모바일: 하단 탭(홈 · 모임방 · 기록 · 친구). 홈은 위 두 탭 [내 일정 | 모임 가능일], 내 일정은 캘린더 아래 그날 목록 + 전체 화면 시간표 칸, 모임방·친구 시간표는 캘린더 아래 바텀시트
- PC: 메뉴가 헤더 가운데로 올라가고 하단 탭은 숨김. 캘린더와 시간표를 나란히 보여주고 바텀시트는 쓰지 않음

## 7. 꼭 지켜야 할 핵심 결정 (요약, 자세한 건 docs)

**바텀시트 (H-02, R-03)**
- 높이 3단: 접힘(2~3줄 보임) / 중간 / 전체. 전체일 때 하단 탭을 가림
- (모임방은 개편 뒤 바텀시트 시간표를 쓰지 않음. 아래는 친구 시간표)
- 드래그는 손잡이와 날짜 줄로. 시간표 칸 위에서 끌면 스크롤
- 칠하기 모드는 없앰. R-03은 [+ 가능한 시간] 또는 빈 칸 누르기 → "가능한 시간 추가" 입력창(시작~끝, 빠른 선택, 여러 날 한 번에). 모임방에는 [내 일정 수정]도 있음(내 캘린더에서 들어온 "불가능" 일정 고치기). 홈은 "가능한 시간"이 아니라 [+ 일정 추가](H-02, 개인 일정)이고, 0.5초 길게 눌러 끌면 여러 칸 선택, 그냥 드래그는 스크롤
- 하루 종일 불가능은 홈 [모임 가능일] 탭에서(하루·여러 날, 되돌리기 토스트). 내 일정에서 길게 누르기는 없앰
- 모임방 등록(0019): 링크·초대로 들어오면 참여만("등록 전"), 본인이 [내 캘린더로 등록](`register_room`)을 눌러야 루틴·일정이 계산에 들어감. 방장은 만들 때 등록. 후보 화면에서 안 되는 후보만 [안 돼요]. 루틴을 바꾸면 등록한 방에 "적용할까요?"

**모임방**
- 개설 설정: 날짜 범위 기본 2개월, [직접 설정]은 내년 같은 달까지. 최소 인원 기본값은 전원
- 날짜 표시: 전원 가능 = 진한 강조색 / 1명만 안 됨 = 연한 색(항상) / 최소 인원 이상 = 더 연한 색 / 미만 = 회색. 색과 함께 실제로 되는 사람 수("4명")를 글자로 보여 줌. "전원"은 정원이 차고 모두 응답했고 모두 되는 날만
- 모임방 목록 거르기: 전체 · 조율 중 · 확정 · 지난 모임(읽기 전용)
- 총원이 차면 모두에게 "후보가 나왔어요" 알림. 총원이 덜 차도 들어온 사람이 모두 응답했으면 방장이 추천 일정을 눌러 확정 가능. 응답 안 한 사람이 있으면 임시 후보만 보이고 추천으로는 확정 불가(방장이 날짜를 직접 정하면 가능). 방장은 [후보 보고 확정하기], 멤버는 [후보 보기]
- 추천 후보: 전원 가능 최대 3개 + 1명만 안 됨 최대 2개, 각각 가까운 날짜순, 하루에 하나(가장 이른 시작 시간). 최종 선택은 방장
- 추천에 시간을 넣을지 켜고 끌 수 있음(`rooms.use_time`). 고치는 화면은 방장이 정한 방식을 따름. 모임 만들기의 [시간도 포함해서 추천받기], 만든 뒤에는 추천 후보 오른쪽 위 [시간 포함](방장은 방 전체에 적용, 모임원·게스트는 자기 화면의 추천만 바뀜)
- 모바일 모임방 상세(R-03~R-05)는 하단 탭을 숨기고 맨 아래를 주 버튼 자리로 씀
- 확정 후: 변경 요청 흐름, 30분 전 리마인더, 모임 안내(장소·링크·비용·준비물·공지)
- 강퇴된 사람은 링크로도 재입장 불가, 스스로 나간 사람은 재입장 가능
- 2주 유지 선택 후에는 다시 묻지 않고 주황색 표시만 유지
- 끝난 모임은 "지난 모임"으로 이동 (읽기 전용, 사용자가 삭제 불가). 방장이 삭제했거나 버려진 방은 남기지 않음
- 목록: 참여한 방이 없으면 빈 화면 문구, 정렬·필터 4종, 기본 정렬(최근 만든 순)일 때만 아직 열어 보지 않은 방(새 모임)을 맨 위로, 나머지 정렬에서는 색 강조만

**친구 (F-01)**
- 친구 시간표는 읽기 전용. 공개 범위: 비공개 / 일정 있음만(기본) / 제목까지 공개
- 차단: 차단당한 사람은 나에게 친구 요청·방 초대를 못 하지만, 초대 링크로는 들어올 수 있음. 상대에게 알리지 않음

**알림 (N-01)**
- 종류별 알림 설정에서 끄면 푸시만 끊기고 알림창에는 남음

## 8. 개발 진행 방식

- 화면 ID 하나 = 작업 단위 하나. 브랜치 이름 예: `feat/H-01-home`
- 커밋 메시지는 한국어로 짧게
- 진행 상황: 모든 화면 개발·Supabase 연결·Vercel 배포가 끝났습니다. 남은 건 실제 폰 점검(5장 "남은 일")
- 추천 개발 순서: C-01 공통 컴포넌트(Button, Modal, Toast, BottomSheet) → Timetable/MonthCalendar → H-01/H-02 → R-01~R-05 → A-01~A-04(Supabase 연결과 함께) → F-01 → M-01 → N-01

## 9. 실행

```bash
npm install
npm run dev    # http://localhost:3000
npm run build
npm run lint
```

## 10. 화면 시안 (`docs/design/`)

디자인 캔버스(https://claude.ai/artifact/FXyaFQoWbDbVxo2hAz4ycM)의 판을 그대로 옮긴 것입니다. 시안과 문서가 다르면 **문서가 기준**이고, 색·모서리 값은 시안의 hex가 아니라 `globals.css` 토큰으로 씁니다.

- `png/`: 판 전체 캡처(1x). 화면마다 번호(①②…)와 설명, 아래쪽에 규칙 카드가 있습니다. 먼저 이걸 보세요.
- `html/`: 같은 판의 HTML(인라인 스타일). 간격·글자 크기를 정확히 재야 할 때 브라우저로 열어 봅니다. 폰트는 `node_modules/pretendard`를 쓰므로 `npm install` 뒤에 열면 됩니다.
- 폰 화면은 390×844(작은 폰 375×667), PC는 1280 폭으로 그렸습니다.

| 화면 ID | 시안 파일 (`png/`, `html/` 같은 이름) |
|---|---|
| C-01 | `C-01-1-토큰-공통컴포넌트`, `C-01-2-모바일틀-바텀시트`, `C-01-3-공통요소`, `C-01-4-공통요소2` |
| A-01 | `A-01-1-로그인`, `A-01-2-이어지는화면` |
| A-02 | `A-02-1-약관동의`, `A-02-2-이어지는화면` |
| A-03 | `A-03-1-닉네임`, `A-03-2-이어지는화면` |
| A-04 | `A-04-1-루틴`, `A-04-2-이어지는화면` |
| H-01 | `H-01-1-홈`, `H-01-2-이어지는화면` |
| H-02 | `H-02-일정편집시트` |
| R-01 | `R-01-모임방목록` |
| R-02 | `R-02-모임개설` |
| R-03 ~ R-05 | `R-03-05-모임방상세` |
| F-01 | `F-01-1-친구목록`, `F-01-2-친구시간표` |
| M-01 | `M-01-내정보` |
| N-01 | `N-01-알림창` |

주의: `C-01-2-모바일틀-바텀시트`는 공통 틀을 보여주려고 먼저 그린 판입니다. 홈 화면의 세부는 더 나중에 그린 `H-01-*`, `H-02-*` 판을 따르세요.
