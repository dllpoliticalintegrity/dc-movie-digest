-- supabase/migrations/20261020120000_kids.sql
-- The film's TMDB genres and US rating, and a kids flag derived from them for
-- the site's "kids" filter. scripts/enrich/tmdb.py fills tmdb_genres and
-- certification; promote_pending_screenings() never writes them, so the daily
-- re-scrape keeps them. kids is computed by the database:
--   not rated R / NC-17, and
--   TMDB genre "Family", or rated G, or a PG-rated animated film,
--   or a series named for kids or children, or a "family films / matinee / series".
alter table public.screenings add column if not exists tmdb_genres text[];
alter table public.screenings add column if not exists certification text;
alter table public.screenings add column if not exists kids boolean not null generated always as (
  coalesce(
    coalesce(certification, '') not in ('R', 'NC-17')
    and (
      'Family' = any (coalesce(tmdb_genres, '{}'::text[]))
      or certification = 'G'
      or ('Animation' = any (coalesce(tmdb_genres, '{}'::text[])) and certification = 'PG')
      or coalesce(series, '') ~* '\m(kids?|children''?s?|family (films?|movies?|matinees?|series|days?|screenings?|fun))\M'
    ),
    false
  )
) stored;
create index if not exists screenings_kids_start_idx on public.screenings (start_at) where kids;
