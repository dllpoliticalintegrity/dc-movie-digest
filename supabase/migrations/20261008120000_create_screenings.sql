-- supabase/migrations/20261008120000_create_screenings.sql
-- One row per showtime. Films are not a separate table: the frontend groups
-- rows by (title, film_year) when it wants a film-centric view, and theaters
-- are defined in scripts/theaters.yaml (the `theater` column is its slug).
create table if not exists public.screenings (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null,
  film_year           int,
  director            text,
  runtime_min         int,
  format              text check (format is null or format in ('35mm','70mm','16mm','dcp','digital','video')),
  series              text,
  description         text,
  poster_url          text,
  tmdb_id             int,
  start_at            timestamptz not null,
  end_at              timestamptz,
  theater             text not null,
  url                 text,
  cost_text           text,
  source              text not null,
  source_external_id  text not null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (source, source_external_id)
);

create index if not exists screenings_start_at_idx on public.screenings (start_at);
create index if not exists screenings_theater_idx  on public.screenings (theater);
create index if not exists screenings_format_idx   on public.screenings (format);

alter table public.screenings enable row level security;

drop policy if exists "anon read screenings" on public.screenings;
create policy "anon read screenings" on public.screenings
  for select using (true);

-- service_role bypasses RLS automatically; no policy needed for writes
