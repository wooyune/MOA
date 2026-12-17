-- pg_cron 실행 기록(cron.job_run_details)은 스스로 지워지지 않아요. moa-jobs가 5분마다 돌아서 1년에 10만 줄쯤 쌓이므로
-- 매일 새벽(한국 시간 13:13 → UTC 04:13) 7일 지난 기록을 지웁니다.
select cron.unschedule('moa-cron-log-cleanup')
where exists (select 1 from cron.job where jobname = 'moa-cron-log-cleanup');

select cron.schedule(
  'moa-cron-log-cleanup',
  '13 4 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
