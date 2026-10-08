-- supabase/migrations/20261008120100_create_staging_screenings.sql
create table if not exists public.staging_screenings (
  id                 uuid primary key default gen_random_uuid(),
  source             text not null,
  external_id        text not null,
  raw_payload        jsonb not null,
  extracted_at       timestamptz not null default now(),
  status             text not null default 'pending'
                       check (status in ('pending','approved','rejected','duplicate')),
  reject_reason      text,
  promoted_event_id  uuid references public.screenings(id) on delete set null,
  unique (source, external_id)
);

create index if not exists staging_screenings_status_idx on public.staging_screenings (status);
create index if not exists staging_screenings_source_idx on public.staging_screenings (source);

alter table public.staging_screenings enable row level security;
-- NO anon policy. service_role bypasses RLS, so writes still work from ingestion.
