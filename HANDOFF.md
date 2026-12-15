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
- Supabase (DB, 인증, 실시간), 카카오 로그인은 Supabase Auth의 Kakao provider
- 카카오톡 공유는 쓰지 않음(초대 링크 복사로 대신). 채팅방(디스코드·오픈채팅) 링크 칸도 두지 않음
- 배포는 Vercel
- **유료 서버는 쓰지 않습니다.** 모든 서비스는 무료 플랜 안에서만 씁니다.

## 4. Next 16 주의사항 (이미 겪은 것)

- `next.config.ts`에 `cacheComponents: true`, `partialPrefetching: true`가 켜져 있습니다.
- `params`는 Promise입니다. `generateStaticParams`가 없는 동적 라우트는 `params`를 읽는 부분을 자식 컴포넌트로 빼고 `<Suspense>`로 감쌉니다. (`app/(main)/rooms/[id]/page.tsx` 참고)
- `usePathname` 같은 클라이언트 훅을 쓰는 컴포넌트도 `<Suspense>`로 감쌉니다. (Header의 NavMenu, (main) layout의 BottomTab)
- `LayoutProps<'/경로'>`, `PageProps<'/경로'>` 전역 타입을 씁니다.
- `next/font/google`은 쓰지 않고 시스템 폰트 스택(Pretendard 우선)을 씁니다.
- 새 API를 쓸 땐 `node_modules/next/dist/docs/`의 문서를 먼저 확인합니다.

## 5. 현재 코드 상태 (작업 브랜치 `claude/compassionate-davinci-65jktr`)

**완료**
- Supabase: `supabase/migrations/0001~0004` 실DB에 적용됨. 다른 사람에게 영향 주는 동작은 전부 SECURITY DEFINER RPC(`0002_functions.sql`)이고 알림도 그 안에서 넣음. pg_cron `run_jobs()` 5분마다.
- 클라이언트: `lib/supabase/{env,client,server}.ts`(`sb()`, `rpc()`), `proxy.ts`(비로그인 → /login?next=), `app/auth/callback`.
- `lib/`: time.ts(날짜 문자열·30분 칸), schedule.ts(반복 일정·루틴·SlotMap), room.ts(computeRoom: 날짜 상태·후보), session.tsx(useSession), data.ts(내 일정 CRUD), rooms.ts, friends.ts, auth.ts, nickname.ts, useMedia.ts.
- 공통: Sheet, Avatar, TopBar, SessionGate(온보딩 미완료 시 가입 화면으로), MonthCalendar, MiniCalendar, TimeRangePicker, Timetable, BottomSheet, CalendarLayout, WeekView, EventEditor.
- 화면: A-01~A-04, H-01/H-02(브라우저 확인), R-01(코드만, 미확인).

**남은 일 (이 순서로)**
1. R-02 `app/(main)/rooms/new` — 이름·게임·플레이 시간·날짜 범위(기본 2개월, 최대 내년 같은 달 말)·최소 인원 → `rpc('create_room', {p_name,p_game,p_playtime,p_start,p_end,p_min})` → 친구 초대 시트(`invite_friends`) + 초대 링크 복사(`inviteUrl`) → `/rooms/[id]`.
2. R-03~R-05 `app/(main)/rooms/[id]` — `roomPhase()`로 분기. 입력(첫 진입 시 `prefillRows`로 미리 채움, 가능한 시간 추가, 내 일정 수정, [이대로 등록]=`submit_availability`), 현황(`computeRoom` 색 캘린더·후보·`confirm_room`), 확정(`request_change`/`resolve_change`/`cancel_confirm`), ⋯ 메뉴(`leave_room`,`transfer_host`,`kick_member`,`delete_room`,`keep_room`). 초대 링크 진입 `/invite/[code]`는 완료.
3. N-01 알림창(알림 type은 `0002_functions.sql`의 notify 호출 참고), F-01 친구(`send_friend_request`,`respond_friend`,`block_user`,`friend_calendar`), M-01 내 정보(`set_profile`, 루틴, 공개 범위, 알림 설정, `withdraw`).
4. 웹 푸시(선택): `public/sw.js`, `app/api/push/route.ts`(web-push 설치됨).
5. `npm run build`·`npm run lint`, 배포 안내(Vercel 환경변수, Supabase 카카오 provider·Redirect URL).

**테스트**
- `.env.local`에 `NEXT_PUBLIC_TEST_LOGIN=1`이면 로그인 화면에 이메일 로그인이 보임(테스트 계정은 Supabase에 있음).
- 클라우드 컨테이너에서는 `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt npx next dev` 로 띄워야 서버에서 Supabase에 닿음.

## 6. 반응형 규칙

- 기준은 Tailwind `md` (768px). **768px 이상은 태블릿 포함 PC 화면**입니다.
- 모바일: 하단 탭(홈 · 모임방 · 친구) + 캘린더 아래 바텀시트
- PC: 메뉴가 헤더 가운데로 올라가고 하단 탭은 숨김. 캘린더와 시간표를 나란히 보여주고 바텀시트는 쓰지 않음

## 7. 꼭 지켜야 할 핵심 결정 (요약, 자세한 건 docs)

**바텀시트 (H-02, R-03)**
- 높이 3단: 접힘(2~3줄 보임) / 중간 / 전체. 전체일 때 하단 탭을 가림
- 드래그는 손잡이로만. 시간표 칸 위에서 끌면 스크롤
- 칠하기 모드는 없앰. R-03은 [+ 가능한 시간] 또는 빈 칸 누르기 → "가능한 시간 추가" 입력창(시작~끝, 빠른 선택, 여러 날 한 번에). 모임방에는 [내 일정 수정]도 있음(내 캘린더에서 들어온 "불가능" 일정 고치기). 홈은 "가능한 시간"이 아니라 [+ 일정 추가](H-02, 개인 일정)이고, 0.5초 길게 눌러 끌면 여러 칸 선택, 그냥 드래그는 스크롤
- 종일 불가능: 길게 누르기 또는 버튼, 되돌리기 토스트 제공
- 루틴으로 미리 채워 두고 [이대로 등록] 한 번 (따로 "루틴대로 등록" 버튼 없음). 루틴을 바꾸면 "이미 기입한 방 N개에도 적용할까요?"

**모임방**
- 개설 설정: 날짜 범위 기본 2개월, [직접 설정]은 내년 같은 달까지. 최소 인원 기본값은 전원
- 날짜 표시: 전원 가능 = 진한 강조색 / 1명만 안 됨 = 연한 색 + "-1" 배지(항상) / 최소 인원 이상 = 연한 색 + "4/6" / 미만 = 회색
- 전원 등록 완료 시 모두에게 알림. 방장은 [후보 보고 확정하기], 멤버는 [후보 보기]
- 추천 후보 최대 5개: 전원 가능을 가까운 날짜순, 하루에 하나(가장 이른 시작 시간). 모자라면 -1 후보로 채움. 최종 선택은 방장
- 모바일 모임방 상세(R-03~R-05)는 하단 탭을 숨기고 맨 아래를 주 버튼 자리로 씀
- 확정 후: 변경 요청 흐름, 30분 전 리마인더 (채팅방 링크 칸 없음)
- 강퇴된 사람은 링크로도 재입장 불가, 스스로 나간 사람은 재입장 가능
- 2주 유지 선택 후에는 다시 묻지 않고 주황색 표시만 유지
- 끝난 모임은 "지난 모임"으로 이동 (읽기 전용, 사용자가 삭제 불가). 방장이 삭제했거나 버려진 방은 남기지 않음
- 목록: 참여한 방이 없으면 빈 화면 문구, 정렬·필터 4종, 기본 정렬(최근 만든 순)일 때만 미기입 방을 맨 위로, 나머지 정렬에서는 색 강조만

**친구 (F-01)**
- 친구 시간표는 읽기 전용. 공개 범위: 비공개 / 일정 있음만(기본) / 제목까지 공개
- 차단: 차단당한 사람은 나에게 친구 요청·방 초대를 못 하지만, 초대 링크로는 들어올 수 있음. 상대에게 알리지 않음

**알림 (N-01)**
- 종류별 알림 설정에서 끄면 푸시만 끊기고 알림창에는 남음

## 8. 개발 진행 방식

- 화면 ID 하나 = 작업 단위 하나. 브랜치 이름 예: `feat/H-01-home`
- 커밋 메시지는 한국어로 짧게
- 진행 상황: 모든 화면의 시안과 문서 정리가 끝났습니다. 다음은 화면별 개발 → Supabase 연결 → Vercel 배포·점검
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
