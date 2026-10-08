-- supabase/migrations/20261008120400_prune_stale_screenings.sql
-- Showtimes get cancelled or rescheduled. A scraper that re-lists a theater's
-- full schedule calls this afterwards with the external ids it saw; any
-- future screening from that source that it did NOT see is removed.
create or replace function public.prune_stale_screenings(p_source text, p_seen_ids text[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_removed int;
begin
  with gone as (
    delete from screenings s
    where s.source = p_source
      and s.start_at > now()
      and not (s.source_external_id = any (p_seen_ids))
    returning s.id
  )
  select count(*) into v_removed from gone;

  delete from staging_screenings se
  where se.source = p_source
    and not (se.external_id = any (p_seen_ids));

  return v_removed;
end;
$$;

revoke all on function public.prune_stale_screenings(text, text[]) from public, anon;
grant execute on function public.prune_stale_screenings(text, text[]) to service_role;
