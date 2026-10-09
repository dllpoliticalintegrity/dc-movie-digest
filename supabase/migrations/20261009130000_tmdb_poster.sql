-- supabase/migrations/20261009130000_tmdb_poster.sql
-- The TMDB poster for a screening's film, kept apart from poster_url (which
-- scrapers fill with whatever image the theater publishes: stills, venue
-- banners, square tiles). promote_pending_screenings() never writes this
-- column, so the daily re-scrape cannot overwrite it; scripts/enrich/tmdb.py
-- fills it.
alter table public.screenings add column if not exists tmdb_poster text;
