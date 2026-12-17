-- 작품 인원("4인 머미"처럼 몇 인 작품인지). 작품마다 하나, 없으면 null.
alter table public.record_works add column if not exists players smallint
  check (players between 1 and 99);

-- 작품을 합칠 때 인원도 다른 감상 칸처럼: 한쪽만 있으면 가져오고, 둘 다 다르면 충돌
create or replace function public.records_regroup(p_from uuid, p_to uuid, p_split uuid default null, p_title text default null)
returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare src record_works; dst record_works; me uuid := auth.uid();
begin
  perform 1 from user_settings where user_id=me for update;
  select * into strict src from record_works where user_id=me and id=p_from for update;
  if p_split is not null then
    if not exists(select from record_plays where work_id=src.id and id<>p_split and status in ('auto','confirmed'))
      then raise exception 'cannot split last play'; end if;
    insert into record_works(collection_id,title,title_edited,collection_edited)
      values(src.collection_id,btrim(p_title),true,true) returning * into dst;
    update record_plays set work_id=dst.id,run_id=null where user_id=me and work_id=src.id and id=p_split;
    if not found then raise exception 'missing play'; end if;
  else
    select * into strict dst from record_works where user_id=me and id=p_to and id<>src.id for update;
    if (src.rating is not null and dst.rating is not null and src.rating<>dst.rating)
       or (src.cover_path is not null and dst.cover_path is not null and src.cover_path<>dst.cover_path)
       or (src.review is not null and dst.review is not null and src.review<>dst.review)
       or (src.one_liner is not null and dst.one_liner is not null and src.one_liner<>dst.one_liner)
       or (src.spoiler_memo is not null and dst.spoiler_memo is not null and src.spoiler_memo<>dst.spoiler_memo)
       or (src.players is not null and dst.players is not null and src.players<>dst.players)
    then raise exception 'record_detail_conflict'; end if;
    update record_works set title_edited=true,collection_edited=true,dup_hint=false,
      rating=coalesce(dst.rating,src.rating),cover_path=coalesce(dst.cover_path,src.cover_path),
      review=coalesce(dst.review,src.review),one_liner=coalesce(dst.one_liner,src.one_liner),
      spoiler_memo=coalesce(dst.spoiler_memo,src.spoiler_memo),
      players=coalesce(dst.players,src.players)
      where id=dst.id;
    -- 반복 일정 연결도 옮김: 다음 회차부터 합친 작품으로 들어옴
    update record_work_series set work_id=dst.id where user_id=me and work_id=src.id;
    if src.source_series is not null then
      insert into record_work_series(user_id,series_id,work_id) values(me,src.source_series,dst.id)
      on conflict (user_id,series_id) do update set work_id=excluded.work_id;
    end if;
    update record_runs set work_id=dst.id where work_id=src.id;
    update record_plays set work_id=dst.id where work_id=src.id;
    delete from record_works where id=src.id;
  end if;
  return dst.id;
end $$;
