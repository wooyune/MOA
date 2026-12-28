-- 백업 범위의 표마다 "이름|줄 수|내용 해시"만 돌려줌. 읽기만 하고 내용은 나오지 않음.
-- 원본과 복구한 DB의 결과를 비교함(verify.sh). 서버 설정이 달라도 같은 값이 나오게 시간대와 정렬을 맞춤.
set timezone = 'UTC'; set extra_float_digits = 1; set row_security = off;
select n.nspname || '.' || c.relname, (xpath('/row/n/text()', x))[1]::text, (xpath('/row/h/text()', x))[1]::text
from pg_class c join pg_namespace n on n.oid = c.relnamespace,
  lateral query_to_xml(format('select count(*) as n, md5(coalesce(string_agg(j, '''' order by j collate "C"), '''')) as h from (select md5(to_jsonb(t)::text) as j from %I.%I t) s', n.nspname, c.relname), false, true, '') x
where n.nspname in ('public', 'auth', 'guest_private', 'record_private') and c.relkind = 'r'
order by 1;
