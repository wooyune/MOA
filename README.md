# MOA

모임 일정을 맞추는 반응형 웹 서비스입니다. Next.js(App Router) + Tailwind CSS로 만들고, Supabase와 Vercel(무료 플랜)을 씁니다.

## 실행

```bash
npm install
npm run dev   # http://localhost:3000
```

## 화면 구조

화면은 "틀(layout)"과 "내용(page)", "부품(components)"으로 나눠져 있습니다.

- `app/layout.tsx`: 모든 화면의 가장 바깥 틀 (html, body)
- `app/(main)/layout.tsx`: 헤더 + 내용 + 하단 탭. 로그인 후 화면이 모두 이 틀을 씁니다.
- `app/(auth)/layout.tsx`: 헤더·탭 없는 가운데 정렬 틀. 로그인·가입 화면용입니다.
- 괄호 폴더 `(main)`, `(auth)`는 주소에 나타나지 않습니다.

반응형 기준은 `md`(768px)입니다. 768px 이상(태블릿 포함)은 PC 화면으로, 메뉴가 헤더에 들어가고 하단 탭이 사라집니다.

## 화면 ID ↔ 파일

| ID | 화면 | 주소 | 파일 |
|---|---|---|---|
| C-01 | 공통 (헤더·하단 탭) | - | `components/layout/` |
| A-01 | 로그인 | `/login` | `app/(auth)/login/page.tsx` |
| A-02 | 약관 동의 | `/signup/terms` | `app/(auth)/signup/terms/page.tsx` |
| A-03 | 닉네임 설정 | `/signup/nickname` | `app/(auth)/signup/nickname/page.tsx` |
| A-04 | 루틴 설정 | `/signup/routine` | `app/(auth)/signup/routine/page.tsx` |
| H-01 | 홈 (내 캘린더) | `/` | `app/(main)/page.tsx` |
| H-02 | 일정 편집 시트 | `/` | `components/calendar/BottomSheet.tsx` |
| R-01 | 모임방 목록 | `/rooms` | `app/(main)/rooms/page.tsx` |
| R-02 | 모임방 개설 | `/rooms/new` | `app/(main)/rooms/new/page.tsx` |
| R-03~05 | 시간 입력 · 현황 · 확정 후 | `/rooms/[id]` | `app/(main)/rooms/[id]/page.tsx` |
| F-01 | 친구 | `/friends` | `app/(main)/friends/page.tsx` |
| F-01 | 친구 타임테이블 | `/friends/[id]` | `app/(main)/friends/[id]/page.tsx` |
| M-01 | 내 정보 | `/me` | `app/(main)/me/page.tsx` |
| N-01 | 알림 | `/notifications` | `app/(main)/notifications/page.tsx` |

## 폴더

```
app/          화면(주소별 폴더)
components/
  layout/     헤더, 하단 탭, 메뉴
  calendar/   월간 캘린더, 타임테이블, 바텀시트
  room/       모임방 목록·멤버·추천 후보
  common/     버튼, 모달, 토스트
lib/          공용 설정과 함수
```
