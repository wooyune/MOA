# 서비스 운영자 안내 (`/admin`)

운영자는 모임방의 방장과 상관없는 별도 권한입니다. 명단은 DB의 `app_admins`에만 있고, 화면이나 API로는 넣거나 뺄 수 없습니다.

| 권한 | 볼 수 있는 것 |
|---|---|
| `owner` | 전체 |
| `viewer` | 현황과 이용 분석만 |

아래 SQL은 모두 Supabase 대시보드 > SQL Editor에서 실행합니다.

## 처음 켤 때 (순서대로)

1. [운영-백업복구.md](../../운영-백업복구.md) 5장 1~6번(백업과 시험 복구)이 끝났는지 확인합니다.
2. `supabase/migrations/0043_ops_base.sql`을 적용합니다.
3. Supabase 대시보드 Authentication에서 인증 앱(TOTP) 방식이 켜져 있는지 확인합니다.
4. 아래 "운영자 넣기"를 실행하고 **바로** `/admin`을 열어 인증 앱을 등록합니다. 등록하기 전에는 비밀번호만 아는 사람이 먼저 등록할 수 있으므로 미루지 않습니다.
5. 기능 공개 화면에서 `beta1~3` 계정의 닉네임(`HANDOFF.md` "테스트")을 테스트 사용자로 넣습니다. 이용 통계에서 빠집니다.

## 운영자 넣기와 빼기

닉네임이 정확한지 먼저 봅니다. 한 줄이 나와야 합니다.

```sql
select id, nickname from public.profiles where lower(nickname) = lower('닉네임');
```

```sql
insert into public.app_admins(user_id, role)
select id, 'owner' from public.profiles where lower(nickname) = lower('닉네임');
```

```sql
delete from public.app_admins
where user_id = (select id from public.profiles where lower(nickname) = lower('닉네임'));
```

지금 명단:

```sql
select p.nickname, a.role, a.created_at from public.app_admins a join public.profiles p on p.id = a.user_id;
```

## 2단계 인증에서 알아 둘 것

- **인증 번호를 확인하면 그 계정으로 로그인한 다른 기기가 모두 로그아웃됩니다**([Supabase 문서](https://supabase.com/docs/reference/javascript/auth-mfa-enroll)). 휴대폰 앱에서도 다시 로그인해야 합니다. 번거로우면 평소 쓰는 계정과 운영자 계정을 따로 둡니다.
- 앱의 다른 화면은 지금처럼 비밀번호만으로 씁니다.
- 로그아웃하면 다음에 `/admin`을 열 때 번호를 다시 넣습니다.

**인증 앱을 잃어버렸을 때**: Supabase 대시보드 Authentication > Users에서 그 계정의 인증 기기를 지운 뒤, 바로 `/admin`에서 다시 등록합니다. 대시보드에 없으면 먼저 아래로 확인하고 지웁니다.

```sql
select f.id, f.status, f.created_at from auth.mfa_factors f
join public.profiles p on p.id = f.user_id where lower(p.nickname) = lower('닉네임');
```

```sql
delete from auth.mfa_factors where id = '위에서 확인한 id';
```

## 현황과 이용 분석 (`/admin`, `/admin/analysis`)

`0047_admin_stats.sql`을 적용해야 숫자가 보입니다. 그 전에는 "불러오지 못했어요"가 나오니 `0043`~`0047`은 이어서 적용합니다.

- 회원 수, 만든 방, 진행 방식, 기록 기능은 적용하자마자 보입니다. 나머지는 이용 통계를 켠 뒤부터 차례로 보입니다: 다음 날 하루 활성, 7일 뒤 주간 활성, 8일 뒤 7일 재사용률, 15일 뒤 확정률, 31일 뒤 나머지.
- "자료 없음"은 0명이 아니라 모으지 않았다는 뜻입니다. 대상이 20명보다 적으면 퍼센트 대신 수만 보입니다.
- "통계 마지막 정리"가 어제가 아니면 밤 작업이 멈춘 것입니다.

## 기능 공개

| 단계 | 보이는 사람 |
|---|---|
| 비활성 | 아무도 |
| 테스트 | 테스트 사용자만 |
| 전체 | 모든 회원 |

- 문제가 생기면 [비활성]으로 바꿉니다. 저장된 내용은 지워지지 않습니다. 열려 있던 화면에는 길면 10분 뒤, 화면으로 돌아올 때 반영됩니다.
- 기능 이름은 그 기능의 마이그레이션(`0044`~)이 넣습니다. 그래서 `0043`만 적용한 때에는 목록이 비어 있습니다.
- `/admin`을 열 수 없을 때는 SQL로 끕니다.

```sql
update public.feature_flags set level = 0, changed_at = now() where key = 'feedback';
```

## 의견 처리 (`/admin/feedback`)

`0044_feedback.sql`을 적용한 뒤에 쓸 수 있습니다. 적용하면 [비활성]으로 시작하니, [테스트]로 먼저 보내 보고 [전체]로 바꿉니다.

- 보낸 사람은 화면에 나오지 않습니다. 회원이 내용에 직접 적은 이름이나 연락처는 그대로 보입니다.
- 상태는 바로 저장되고 회원의 [내가 보낸 의견]에 보입니다. 상태만 바꿀 때는 알림이 가지 않습니다.
- 같은 의견은 원본 하나에 묶습니다. 묶인 의견은 원본의 상태를 따라가고, 답변은 따라가지 않으니 필요하면 하나씩 답합니다.
- 답변 알림은 의견마다 처음 한 번만 갑니다.
- 완료로 바꾼 지 1년이 지나면 지워집니다. 회원이 탈퇴하면 바로 지워집니다.
- 메뉴에서 새 의견 수를 따로 알려 주지 않습니다. 가끔 열어 봅니다.

## 새 소식 (`/admin/news`)

`0045_news.sql`을 적용한 뒤에 쓸 수 있습니다. [비활성]으로 시작합니다.

- 게시해도 기능 공개가 [비활성]이면 아무에게도 보이지 않습니다. 먼저 [테스트]에서 글을 확인하고 [전체]로 바꿉니다.
- 게시하면 ⋯ 메뉴에 점과 숫자만 생깁니다. 팝업, 알림창, 푸시로는 알리지 않습니다. 회원이 꼭 봤다는 뜻은 아닙니다.
- 게시 중인 글을 고치면 바로 바뀌지만 새 글로 다시 표시되지 않습니다. 다시 알리려면 내렸다가 게시합니다.
- 화면에는 최근 50개까지 보입니다.

## 이용 통계

`0046_stats.sql`은 꺼진 채로 적용됩니다. **새 처리방침(약관 버전 3)에 동의한 회원만** 모으므로, 먼저 켜도 시행 전에는 아무것도 모이지 않습니다.

1. `docs/약관/개정안/공지.md`의 정할 것을 모두 정하고, 새 소식으로 알립니다.
2. 7일 뒤 처리방침을 바꾼 코드를 배포합니다.
3. 기능 공개에서 [이용 통계 수집]을 [전체]로 바꿉니다. 다음 날 밤부터 하루치 합계가 쌓입니다.

- 문제가 생기면 [비활성]으로 바꿉니다. 모으는 것만 멈추고, 이미 적힌 방이 확정되거나 지워진 때는 이어서 적습니다. 그날부터는 0이 아니라 "자료 없음"이 되고, 그날이 낀 비율은 계산하지 않습니다.
- 밤 작업이 제대로 도는지 봅니다. 켜 두었다면 어제 날짜의 줄이 있어야 합니다.

```sql
select metric, num, den from public.stat_daily where day = public.kst_today() - 1 order by metric;
```

## 되돌리기

뒤 번호부터 되돌립니다. `supabase/rollback/0047.sql`은 읽기 함수만 없애고 자료는 그대로입니다. `supabase/rollback/0046.sql`은 모은 통계를 모두 지우니 먼저 `stat_daily` 표를 내보냅니다. `supabase/rollback/0045.sql`은 쓴 소식을 모두 지우니 먼저 `announcements` 표를 내보냅니다. `supabase/rollback/0044.sql`은 회원이 보낸 의견을 모두 지우니 먼저 `feedback` 표를 내보냅니다.

`supabase/rollback/0043.sql`. 회원의 기존 표는 건드리지 않습니다. 운영자 명단과 작업 기록이 지워지니 먼저 내보냅니다. 코드는 그대로 두어도 `/admin`은 "페이지를 찾을 수 없어요"가 되고 앱은 지금처럼 동작합니다.
