-- 0048 적용 앞뒤 비교. 읽기만 함. 표마다 줄 수와 내용 해시만 돌려주고 사용자 내용은 나오지 않음.
-- 적용 바로 전과 바로 뒤에 한 번씩 실행해 두 결과가 같은지 봄. 0048이 더하는 칸(rooms의 세 칸)은 빼고 셈.
-- 그 사이 누가 앱을 쓰면 그 표만 달라질 수 있으니, 다르면 updated_at·created_at으로 새 사용인지 확인.
select c.relname as "표",
  (xpath('/row/n/text()', x))[1]::text::int as "줄 수",
  (xpath('/row/h/text()', x))[1]::text as "내용 해시"
from pg_class c,
  lateral query_to_xml(format('select count(*) as n, md5(coalesce(string_agg(j, '''' order by j), '''')) as h from (select md5((to_jsonb(t) - array[''series_id'',''episode'',''changed_from''])::text) as j from public.%I t) s', c.relname), false, true, '') x
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname not in ('room_info', 'recheck_requests')
order by 1;
