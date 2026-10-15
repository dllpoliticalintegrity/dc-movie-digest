# Da MoVies (dc-movie-digest) — Design

**Date:** 2026-10-08
**Project:** `dc-movie-digest` — repertory / art-house / museum film showtimes around Washington, DC.
**Model:** [Revival Houses](https://www.revivalhouses.com/) (Los Angeles). **Skeleton:** `dc-events-digest`.

## 1. Goal

A public, browse-only site answering "what old, rare or special films are showing around DC this week, and where?" One week per page, every showtime grouped by film, with the theater, format (35mm / 70mm / DCP) and series visible at a glance. Theater pages, area pages, and a remembered "my theaters" filter. No sign-in, no accounts, no ticketing.

## 2. What Revival Houses does, and what we keep

Revival Houses is a static site regenerated daily: home lists upcoming screenings grouped by date; a theater filter (remembered in localStorage) hides venues; a calendar jumps to a date; a "condensed view" collapses a film's multiple showtimes into one card; `/theaters/<slug>` and `/areas/<slug>` show the same listings filtered to one venue or one part of town; a status line reads "N total films across M theaters | K added today". Format, series and anniversaries are prose notes on each screening; posters come from TMDB.

Kept: day grouping, film-level grouping with per-showtime chips (their "condensed view" is our default, with a flat "by time" toggle), remembered theater filter, date jump, theater and area pages, status line, TMDB attribution.
Changed: format and series are structured columns; every week has a URL (`/week/2026-10-12`) instead of hash anchors; data comes from each DC theater's own site, never from Revival Houses.

## 3. Data model

```sql
screenings (
  id uuid, title text, film_year int, director text, runtime_min int,
  format text check in ('35mm','70mm','16mm','dcp','digital','video'),
  series text, description text, poster_url text, tmdb_id int,
  start_at timestamptz, end_at timestamptz,
  theater text,              -- scripts/theaters.yaml slug
  url text, cost_text text,
  source text, source_external_id text, unique (source, source_external_id)
)
staging_screenings (source, external_id, raw_payload jsonb, status, reject_reason, promoted_event_id)
ingestion_state (source, last_run_at, last_cursor, last_status, last_error)
```

There is no `films` or `theaters` table. A film is `(title, film_year)` grouped client-side; theaters and areas are yaml read by both halves. `tmdb_id = 0` marks "looked up, no match" so enrichment does not retry. `tmdb_poster text` (migration 20261009130000) holds the TMDB poster path; scrapers never write it, so it survives re-scrapes, and enrichment backfills it for rows matched before the column existed.

### Garbage filter: `promote_pending_screenings(p_source)`

| reject_reason | rule |
|---|---|
| `missing_required` | no title, start_at or theater |
| `past_date` | start more than a day ago |
| `bad_datetime` | start more than a year out |
| `bad_format` | format outside the allowed list |
| `duplicate` | another *source* already lists a similar title at the same theater within 15 minutes |

Survivors upsert on `(source, source_external_id)`; `film_year`, `director`, `runtime_min`, `poster_url`, `tmdb_id` use `coalesce(new, old)` so enrichment is not clobbered by the next scrape.

### Pruning: `prune_stale_screenings(p_source, p_seen_ids[])`

Called by sources with `lists_full_schedule = True` after a complete, un-truncated run: future rows of that source whose external id was not seen are deleted. An empty fetch never prunes.

## 4. Sources

| key | theaters | how |
|---|---|---|
| `afisilver` | AFI Silver | `POST admin-ajax.php action=getCalender` per month → `td.date_cell > div.single_movie > p.movie_shows > a`; Vista attribute icons give format (THIRTYFIVE) and flags (FREE, GUEST…); detail page credit line gives director / year / runtime |
| `suns` | Suns Cinema | `/wp-json/nj/v1/showtime/listings` (+ `/nj/v1/show/<id>` for director, page link) |
| `avalon` | Avalon | Agile `feed.ashx?…&showslist=true&format=json`; CustomProperties for Release Year / Director; content-type checked because Agile's bot check answers 200 HTML |
| `miracle` | Miracle Theatre | Veezi `/sessions/?siteToken=…` JSON-LD events (HTML fallback) |
| `greenbelt` | Greenbelt Cinema | `sitemap.xml` → `/movie/<slug>/` prerendered pages: JSON-LD Movie + `<h2><a href=…/checkout/showing/…>` showtimes (no year → next occurrence) |
| `alamo` | Alamo DC, Crystal City | `/s/mother/v2/schedule/market/dc-metro-area` sessions ⋈ presentations; `superTitle` = series; per-presentation endpoint for runtime / release year |
| `loc` | Packard Campus, Library of Congress | `loc.gov/events/?fa=subject:film+and+video+screenings&fo=json`; "(1947)" in title, "Directed by X. Color, 100 min." in description |
| `smithsonian` | Freer (Hirshhorn mapped, currently empty) | `trumba.com/calendars/smithsonian-events.json?search=film`; Venue / Categories custom fields |
| `nga` | National Gallery | `/calendar?type[103026]=103026` cards; blocked by Cloudflare from some networks → warning, no rows |
| `landmark` | Atlantic Plumbing, Bethesda Row | `/api/gatsby-source-boxofficeapi/schedule?theaters={"id":"X0WLT"…}`; titles from the build's `page-data/sq/d/3836549025.json`, series from `…/3362424247.json` |

| `amc`, `regal` | 13 AMC and 9 Regal theaters (theaters.yaml entries with `fandango_id`) | Fandango `napi/theaterCalendar/{FID}` → `napi/theaterMovieShowtimes/{FID}?startDate=` per day, 14-day window, `Referer: https://www.fandango.com/` required; `ticketingDate` is theater-local; amenities give format (`70MM Film` → 70mm, IMAX + 70mm → imax70, IMAX → imax) and notes; titles like "Pan's Labyrinth 20th Anniversary (2026)" lose the marker and the reissue year; Fathom Features → series "Fathom Events", reissue markers → "Re-release", bare titles with no or an old release date → "Repertory" |
| `imax` | Lockheed Martin IMAX, Airbus IMAX | bigscreen.com `Marquee.php?theater={9785,1251}&view=sched&showdate=` per day, 14 days; "10:30a" = AM, bare = PM; category header → series |

Every source is fixture-tested against a trimmed real response saved on 2026-10-08 (multiplexes and IMAX on 2026-10-09). Scrapers never call an LLM.

## 4b. Newsletter

`scripts/newsletter/build.py` is pure: rows → `Issue` (films grouped as on the site, multiplex specials only; listed = `score` ≥ 2 where print +4, older +2, programme +1, repertory house +1, free +1; specials = runs ≥ 3 days or ≥ 3 theaters; the rest by day, ≤ 6 a day, split into This Weekend / Next Week at the first Monday) → Markdown in the Digest's format: `- [Title (35mm) (free!)](theater page) @ Theater`, chains named by chain, "Lots of Theaters" from three names, and a plain HTML preview. The window is 10 days from the day after the send. `publish.py` fetches the window from Supabase, writes both files, and creates a Buttondown draft (`POST api.buttondown.com/v1/emails`, `Authorization: Token`, body = Markdown with the `plaintext` editor-mode comment, `status: draft`, or `about_to_send` with `--publish`). The Thursday 12:00 UTC cron runs with `--publish` (a manual run can choose draft or files-only); nothing is sent for an empty window, and files-only when `BUTTONDOWN_API_KEY` is missing. `scripts/site.yaml` is read by both halves. `setup.py` is design-as-code for Buttondown: it PATCHes `/v1/newsletters/{id}` in groups (identity, templates, header/footer HTML, confirmation email, email CSS, archive CSS from `scripts/newsletter/design/`), reporting any group Buttondown refuses; the wordmark and icon PNGs it references are rendered once into `public/newsletter/`.

## 5. Frontend

Routes: `/` and `/posters/:isoDate` (the poster wall, the default: one card per film showing that week, sortable featured / most showtimes / a–z, typographic placeholder when TMDB has no poster, greyed out once every showtime of the film that week has passed; a card opens a popout with the film's facts and every showtime that week grouped by day, and a showtime opens the usual detail modal on top; `/posters` redirects to `/`), `/calendar` and `/month/:yyyy-mm` (monthly calendar: a Monday-first grid, one cell per day, each naming the day's films with a theater abbreviation only (no showtimes or series line in the cell: a film opens a `FilmPopout` with its showtimes for the day, each a `ShowtimeChip` opening the detail modal), showing the day's top five films in time order, ranked by `filmScore` (film print +4, film two or more years old +2, series screening +1, ties to the earlier film), with an expand button and a "+ N more" link that open a popout listing the whole day; modeled on Alamo Drafthouse's monthly calendar), `/week` and `/week/:isoDate` (the week feed), `/map` (Leaflet map, lazy-loaded: DC Neighborhood Clusters from DC GIS layer 17, simplified to ~60 KB and bundled because the service sends no CORS header; theater markers from `lat`/`lng` in theaters.yaml with next-showtime popups; clicking a cluster lists its theaters), `/theaters`, `/theaters/:slug`, `/areas`, `/areas/:slug`, `/screening/:id`, `/about`, `/newsletter` (signup form, or a placeholder until `site.yaml:newsletter.username` is set). `NewsletterPrompt` mounts in `Page`: the `SignupForm` (a JSON POST to the Worker's `/api/subscribe`, which creates the subscriber through Buttondown's API with `type: unactivated`, the visitor's IP and a honeypot check, and answers pending / subscribed / invalid / rejected / unavailable; a plain form post gets a 303 back to `/newsletter?status=…`) in the Dialog shell, shown 30 s into the visit (start kept in `sessionStorage`) or at once on the header's Sign Up button (a window event), snoozed 60 days on dismissal and retired once a signup succeeds (`localStorage` `dcmd.newsletter`).

Filter state is the query string: `?theaters=a,b` (absent = all, or the remembered localStorage choice; empty = explicitly all), `?formats=35mm,70mm`, `?era=new|rerelease` (new = `film_year >= current year - 1`, rerelease = `film_year <= current year - 2`, unknown years only under all), `?view=list`, `?multiplex=all`. At theaters flagged `multiplex: true` the listings show only special screenings unless `?multiplex=all`: the query adds `or(theater.not.in.(multiplexes…), series.not.is.null, format.in.(35mm,70mm,16mm,imax70), film_year.lte.<year-2>)`, which also keeps the month calendar to a few thousand rows instead of ~15,000. Area pages use the same default; theater pages list everything. Weeks run Monday–Sunday in the viewer's local time; a 10pm show stays on its evening. Showtimes that started over an hour ago are dimmed.

Look: a dark auditorium with amber marquee accents (`screen #141210`, `cream #f3ecd8`, `marquee #f2b134`, `reel #d7263d` for film-gauge badges), Limelight for the masthead, Georgia for titles, JetBrains Mono for times and metadata.

### Search engines

The SPA serves one HTML shell, so without help every URL looks the same to a crawler. The Cloudflare Worker that serves the build (`worker/index.ts`, `run_worker_first` for page routes, assets bypass it) rewrites the shell per route: title, meta description, canonical URL (always `https://damovies.org` + path, no query string), Open Graph and Twitter tags, and for screenings and theaters schema.org JSON-LD (`ScreeningEvent` with its `Movie` and `MovieTheater`; `MovieTheater` with upcoming `event`s). The metadata builders (`src/lib/seo.ts`, `src/lib/jsonld.ts`) are pure and shared: the Worker feeds them a registry parsed from the YAML at deploy (`worker/registry.ts`, js-yaml over wrangler Text modules), the app the YAML Vite bundles, and the app uses the same titles for `document.title` on client-side navigation. Screening and theater data come from Supabase's REST endpoint with the anon key (Worker secrets), cached at the edge for ten minutes. Unknown routes and ids answer 404 + `noindex`. `/sitemap.xml` lists the fixed pages, theaters, areas and the next 30 days of default-visible screenings (paged out of PostgREST, cached an hour); `robots.txt` is static. Film titles and showtimes everywhere render as `<a href="/screening/:id">` (`ScreeningLink`), with a plain click intercepted to open the detail modal and modified clicks left to the browser, so the screening pages are reachable by crawling.

## 6. Testing

- Python: pure-function tests for title/format/runtime/director parsing; one parser test per source against its fixture; runner tests with Supabase stubbed; TMDB enrichment with mocked HTTP. DB-side behaviour of the SQL functions is exercised by the first real ingest run (see README).
- Frontend: Vitest + Testing Library for grouping, filter state round-trips, the week section, the listings page navigation, the poster wall and film popout, the filter panel and the detail modal.
