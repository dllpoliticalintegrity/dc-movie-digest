-- supabase/migrations/20261009120000_screening_formats.sql
-- Adds IMAX to the projection formats and moves the allowed list into one
-- function, so a future format is a one-line change here instead of edits to
-- both the table constraint and promote_pending_screenings().
--
--   imax70  70mm IMAX film (a film print; ranks with 35mm/70mm/16mm)
--   imax    digital IMAX (laser or xenon)
create or replace function public.is_screening_format(f text)
returns boolean
language sql
immutable
as $$
  select f is null or f in ('35mm','70mm','16mm','imax70','imax','dcp','digital','video')
$$;

alter table public.screenings drop constraint if exists screenings_format_check;
alter table public.screenings add constraint screenings_format_check check (public.is_screening_format(format));

create or replace function public.promote_pending_screenings(p_source text default null)
returns table (
  source        text,
  staged        int,
  approved      int,
  rejected      int,
  reasons       jsonb
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source            text;
  v_staged            int;
  v_approved          int;
  v_rejected          int;
  v_reasons           jsonb;
begin
  for v_source in
    select distinct se.source
    from staging_screenings se
    where se.status = 'pending'
      and (p_source is null or se.source = p_source)
  loop
    -- 1) Mark rejects with a single UPDATE that picks the first matching reason
    update staging_screenings se
    set status = 'rejected',
        reject_reason = case
          when (se.raw_payload->>'title') is null
               or btrim(se.raw_payload->>'title') = ''
               or (se.raw_payload->>'start_at') is null
               or (se.raw_payload->>'theater') is null then 'missing_required'
          when (se.raw_payload->>'start_at')::timestamptz < (now() - interval '1 day') then 'past_date'
          when (se.raw_payload->>'start_at')::timestamptz > (now() + interval '1 year') then 'bad_datetime'
          when not public.is_screening_format(se.raw_payload->>'format') then 'bad_format'
        end
    where se.source = v_source
      and se.status = 'pending'
      and (
        (se.raw_payload->>'title') is null
        or btrim(se.raw_payload->>'title') = ''
        or (se.raw_payload->>'start_at') is null
        or (se.raw_payload->>'theater') is null
        or (se.raw_payload->>'start_at')::timestamptz < (now() - interval '1 day')
        or (se.raw_payload->>'start_at')::timestamptz > (now() + interval '1 year')
        or not public.is_screening_format(se.raw_payload->>'format')
      );

    -- 2) Mark cross-source duplicates: another source already lists a similar
    --    title at the same theater within 15 minutes (e.g. a museum-wide
    --    calendar and the museum's own listing).
    update staging_screenings se
    set status = 'duplicate',
        reject_reason = 'duplicate'
    where se.source = v_source
      and se.status = 'pending'
      and exists (
        select 1
        from screenings s
        where s.source <> se.source
          and s.theater = se.raw_payload->>'theater'
          and abs(extract(epoch from (s.start_at - (se.raw_payload->>'start_at')::timestamptz))) <= 900
          and similarity(s.title, se.raw_payload->>'title') >= 0.6
      );

    -- 3) Promote remaining pending rows (idempotent upsert on source + external id)
    with promoted as (
      insert into screenings (
        title, film_year, director, runtime_min, format, series, description,
        poster_url, tmdb_id, start_at, end_at, theater, url, cost_text,
        source, source_external_id, updated_at
      )
      select
        btrim(se.raw_payload->>'title'),
        nullif(se.raw_payload->>'film_year','')::int,
        se.raw_payload->>'director',
        nullif(se.raw_payload->>'runtime_min','')::int,
        se.raw_payload->>'format',
        se.raw_payload->>'series',
        se.raw_payload->>'description',
        se.raw_payload->>'poster_url',
        nullif(se.raw_payload->>'tmdb_id','')::int,
        (se.raw_payload->>'start_at')::timestamptz,
        nullif(se.raw_payload->>'end_at','')::timestamptz,
        se.raw_payload->>'theater',
        se.raw_payload->>'url',
        se.raw_payload->>'cost_text',
        se.source,
        se.external_id,
        now()
      from staging_screenings se
      where se.source = v_source
        and se.status = 'pending'
      on conflict on constraint screenings_source_source_external_id_key do update
        set title         = excluded.title,
            film_year     = coalesce(excluded.film_year, screenings.film_year),
            director      = coalesce(excluded.director, screenings.director),
            runtime_min   = coalesce(excluded.runtime_min, screenings.runtime_min),
            format        = excluded.format,
            series        = excluded.series,
            description   = excluded.description,
            poster_url    = coalesce(excluded.poster_url, screenings.poster_url),
            tmdb_id       = coalesce(excluded.tmdb_id, screenings.tmdb_id),
            start_at      = excluded.start_at,
            end_at        = excluded.end_at,
            theater       = excluded.theater,
            url           = excluded.url,
            cost_text     = excluded.cost_text,
            updated_at    = now()
      returning id, source_external_id as ev_ext_id
    )
    update staging_screenings se
    set status = 'approved',
        promoted_event_id = p.id
    from promoted p
    where se.source = v_source
      and se.external_id = p.ev_ext_id;

    -- 4) Tally for return
    select count(*) into v_staged
      from staging_screenings s5 where s5.source = v_source;
    select count(*) into v_approved
      from staging_screenings s5 where s5.source = v_source and s5.status = 'approved';
    select count(*) into v_rejected
      from staging_screenings s5 where s5.source = v_source and s5.status in ('rejected','duplicate');
    select coalesce(jsonb_object_agg(t.reject_reason, t.n), '{}'::jsonb) into v_reasons
      from (
        select s5.reject_reason, count(*)::int n
        from staging_screenings s5
        where s5.source = v_source and s5.reject_reason is not null
        group by s5.reject_reason
      ) t;

    source := v_source;
    staged := v_staged;
    approved := v_approved;
    rejected := v_rejected;
    reasons := v_reasons;
    return next;
  end loop;
end;
$$;

revoke all on function public.promote_pending_screenings(text) from public, anon;
grant execute on function public.promote_pending_screenings(text) to service_role;
