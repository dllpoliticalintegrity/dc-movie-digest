# Da MoVies

Repertory, art-house and museum film showtimes around Washington, DC, pulled daily from each theater's own listings and shown in one weekly view, browsable by theater and by area. Modeled on Los Angeles's [Revival Houses](https://www.revivalhouses.com/) and built from the same bones as [dc-events-digest](https://github.com/dllpoliticalintegrity/dc-events-digest).

## Architecture

Two halves separated by Supabase:

- **Ingestion**: Python scrapers in GitHub Actions (daily cron) → write to `staging_screenings` → SQL `promote_pending_screenings()` garbage-filters into `public.screenings` → `prune_stale_screenings()` drops future showtimes a full re-listing no longer contains (cancellations, reschedules). An optional TMDB step matches every film to a TMDB id, stores its poster in `tmdb_poster` (a column the scrapers never write, so re-scrapes keep it), and fills year / director for films a theater lists bare.
- **Frontend**: Vite + React + TS + Tailwind SPA, served by a Cloudflare Worker (`worker/`), reads `public.screenings` via supabase-js. The default page (`/`) is the poster wall: one TMDB poster per film showing that week (`/posters/:isoDate` for another week), greyed out and moved to the end once all of a film's showtimes that week have passed; clicking a poster opens a popout with that film's showtimes for the week, grouped by day. `/calendar` is a monthly calendar in the manner of Alamo Drafthouse's (one cell per day naming that day's top five films and their theaters, ranked film prints first, then older films, then series screenings; a film opens a popout with its showtimes for that day, and an expand button on each day opens a popout with every film), and `/week` a week-at-a-time feed (in the current week it starts at today; earlier days of the week are left out). `/map` shows every theater on DC's Neighborhood Clusters (DC GIS) over an Esri dark basemap; refresh the bundled boundaries with `python -m scripts.fetch_dc_clusters`, and give new theaters coordinates with `python -m scripts.geocode_theaters` (US Census geocoder). Every showtime and calendar day is in DC time (`src/lib/dates.ts`), whatever timezone the visitor's device uses; test fixtures are written in DC time with `dc(...)` from `src/test/fixtures.ts`. Listings filter by theater, projection format and era (new releases = films from this year or last; rereleases = anything older; films with no known year only appear under "all"). Theaters and areas are not in the database: they live in `scripts/theaters.yaml` and `scripts/areas.yaml`, which both the scrapers and the frontend read.

**Phones.** Below 640px (Tailwind's `sm`) the site has its own layout: a marquee masthead between two rows of bulbs, a tab bar at the bottom of the screen (`src/components/layout/TabBar.tsx`; the sections without a tab are behind "More"), dialogs and the full filters as sheets that rise from the bottom (`Dialog.tsx`), showtimes grouped under each theater (`Showtimes.tsx`), a strip of days on the week feed (`DayRail.tsx`), and a calendar that shows the whole month with the chosen day's films under it (`PhoneMonth.tsx`). Size and spacing differences are `max-sm:` classes, so they cannot touch the wider layouts; only where the structure differs does a component ask `useIsPhone()`. Tap targets are at least 44px high. The bulbs hold still for visitors who prefer reduced motion.

**Search engines and link previews.** The Worker in front of the build (`worker/index.ts`) serves every page route the same `index.html`, rewritten with that route's own title, description, canonical URL and Open Graph / Twitter tags (`src/lib/seo.ts`, shared with the app, which keeps `document.title` in step as you navigate). A screening page is looked up in Supabase first, so its title names the film, theater and time, its preview image is the poster, and its head carries schema.org `ScreeningEvent` data; a theater page carries `MovieTheater` data with its upcoming screenings as events (`src/lib/jsonld.ts`). Inside the empty `<div id="root">` the Worker also writes the page's own heading, text and links as plain HTML (`worker/body.ts`): the week's films on the poster wall, the month's on the calendar, each day's showtimes on the week feed and on theater and area pages, the screening's details, the About text, with every time in DC time. Crawlers that do not run JavaScript (AI answer engines, most link previewers) read that; the app's `createRoot().render()` replaces it on load. The About copy lives in `src/lib/about.ts` so the page and the Worker say the same thing. Descriptions are kept to 160 characters (`DESCRIPTION_MAX`), and `www.` requests are redirected to the bare domain. Unknown routes, theaters, areas and screening ids answer 404 with `noindex`. `/sitemap.xml` is generated on request from the registries and the next 30 days of default-visible screenings (multiplexes only through their specials); `public/robots.txt` points to it. Every film title and showtime in the calendar, week feed, poster wall and popouts is a real link to `/screening/:id` that a plain click opens as the detail modal, so crawlers can reach every screening. Asset paths (`/assets/*`, images, `robots.txt`) bypass the Worker (`run_worker_first` in `wrangler.jsonc`). Facebook's Sharing Debugger warns about a missing `fb:app_id` until a Facebook App ID is set as `facebook_app_id` in `scripts/site.yaml`; the preview works without it.

**Analytics.** Cloudflare Web Analytics counts visits. The Worker adds Cloudflare's beacon script to the head of every page it serves when `cloudflare_analytics_token` in `scripts/site.yaml` is set (the token from the dashboard's JS snippet; it is public). It counts single-page-app navigation too, sets no cookies, and needs no consent banner. Blank leaves the beacon out.

See [`docs/2026-10-08-dc-movie-digest-design.md`](docs/2026-10-08-dc-movie-digest-design.md) for the full design.

## Theaters covered

| Theater | Area | Source |
|---|---|---|
| AFI Silver Theatre | Silver Spring | month calendar fragment (admin-ajax) + film detail pages |
| Suns Cinema | Mount Pleasant | Filmbot `/wp-json/nj/v1/showtime/listings` |
| The Avalon Theatre | Chevy Chase DC | Agile Ticketing JSON feed |
| Miracle Theatre | Barracks Row | Veezi sessions page (JSON-LD) |
| Greenbelt Cinema | Greenbelt, MD | sitemap → prerendered film pages (JSON-LD + showtimes) |
| Alamo Drafthouse DC, Crystal City | Bryant St NE, Arlington | `drafthouse.com/s/mother/v2/schedule/market/dc-metro-area` |
| Library of Congress (Packard Campus, Capitol Hill) | Culpeper, Capitol Hill | `loc.gov/events/?fo=json` |
| Freer Gallery (National Museum of Asian Art) | National Mall | Smithsonian Trumba calendar feed |
| National Gallery of Art | National Mall | calendar HTML (films filter) |
| Landmark Atlantic Plumbing, Bethesda Row | Shaw, Bethesda | Landmark showtimes API + static movie/series queries |
| 4EYE Film Center | Southwest Waterfront | the site's "What's On" page (`4eyefilmcenter.org/now-playing/`), each showing linked to its EvolvArts ticket page |
| Angelika Mosaic, Angelika Pop-Up at Union Market | Fairfax, Union Market | Reading Cinemas API (`production-api.readingcinemas.com`; a bearer token from its public settings call, then one request per cinema-day for 42 days) |
| LOOK Dine-In Cinemas Reston, Tysons at the Boro | Reston, Tysons | `lookcinemas.com/graphql` `showingsForDate`, one request per site-day for 35 days |
| 13 AMC theaters (Georgetown, Courthouse Plaza, Shirlington, Hoffman Center, Tysons, Worldgate, Wheaton, Montgomery, Rio, Rivertowne, Academy, Capital Center, Center Park) | DC, Northern Virginia, Montgomery, Prince George's | Fandango listings JSON (see below) |
| 9 Regal theaters (Gallery Place, Ballston, Kingstowne, Springfield, Fairfax, Majestic, Rockville, Hyattsville, Laurel) | DC, Northern Virginia, Silver Spring, Montgomery, Prince George's | Fandango listings JSON (see below) |
| Smithsonian IMAX: Lockheed Martin (Air and Space, on the Mall) and Airbus (Udvar-Hazy Center) | National Mall, Chantilly | BigScreen Cinema Guide schedule pages |

**First-run theaters.** AMC, Regal, LOOK and Angelika are marked `multiplex` in `theaters.yaml`. They are part of the default view, but only through their special screenings: a series, a film print, or a film at least two years old. LOOK's title classes (Flashback Cinema, Fright Nights, Met Opera and the like) become the series that qualify, and its private-party placeholders and sports broadcasts are skipped. Angelika's signature series, restorations, anniversary reissues and Q&As qualify; its other bookings are first-run and carry their booking year, so a TMDB title search cannot mistake a new film for an older namesake. The filter panel's "no chains" preset drops these theaters, and its every-showtime switch (`?multiplex=all`) lists all their showtimes. AMC and Regal answer scripted requests to their own sites with Cloudflare challenges, so both scrapers read the JSON that fandango.com's theater pages load (`/napi/theaterCalendar/{id}`, `/napi/theaterMovieShowtimes/{id}`). That API is undocumented and Fandango's terms of use restrict automated access; the scrapers keep to a 14-day window, one request per theater-day with a pause, and `enabled: false` on the `amc` / `regal` entries in `sources.yaml` turns them off. Together they list about 1,000 showtimes a day, so the site shows only their special screenings by default (a series such as Fathom Events, re-releases and repertory bookings, a film print, or a film at least two years old). Fandango's "Fathom Features" label marks Fathom's first-run releases, not events, so it does not count. Each multiplex's own page lists everything.

**Kids filter.** The filter panel's "kids" toggle (`?kids=1`) lists films the database marks `kids`: not rated R or NC-17, and TMDB genre Family, or rated G, or a PG-rated animated film, or a series named for kids or children. TMDB enrichment fills each film's genres and US rating (`tmdb_genres`, `certification`); the flag itself is a generated column from `supabase/migrations/20261020120000_kids.sql`. The toggle stays hidden until that migration has been applied. It combines with the theater, format and era filters, and it lists every kids showtime, so the first-run chains' new family releases appear too, not just their reruns.

**Smithsonian IMAX.** si.edu and its ticket seller block scripted requests and the Smithsonian events feed has no IMAX shows, so the `imax` scraper reads the BigScreen Cinema Guide's per-day schedule pages (a third-party listings site; check its terms before relying on it) and links to the official si.edu theater pages. The Samuel C. Johnson IMAX at Natural History closed in 2017.

Known gaps, all documented in `theaters.yaml` notes: the Hirshhorn's site blocks automated fetches and its film program is not in the Smithsonian feed; Landmark's E Street Cinema has disappeared from Landmark's own data; nga.gov sits behind a Cloudflare challenge that may block GitHub's runners (the scraper logs a warning and stages nothing when that happens).

## Newsletter

`.github/workflows/newsletter.yml` sends two issues a week, both at 6pm Eastern (22:00 UTC in summer, 23:00 UTC in winter: both are scheduled, and the one that is not 6pm in New York that week skips itself): on **Sunday** the week edition, Monday through Sunday (**Weekly Specials**, then **This Week**), and on **Thursday** the weekend edition, Friday through Sunday (**Weekend Specials**, then **This Weekend**). `python -m scripts.newsletter.publish --edition week|weekend` reads those days' screenings and builds a short issue in the format of the original DC Movie Digest: one line per film, "Title @ Theater" linked to the theater's page, specials first (runs of four or more days, every day of the weekend in the weekend edition, or films at three or more theaters), then one list per day, at most eight films a day and two from any one theater. `--edition digest` still builds the older ten-day issue (Friday through the Sunday after next, **This Weekend** and **Next Week**); a manual run of the workflow picks the edition. Only repertory screenings are listed (older films, film prints, series and special events, free shows); AMC and Regal only through their special screenings. The scheduled run **sends it** through [Buttondown](https://buttondown.com) (an issue with no screenings in its window is not sent). Copies of the issue (`.md` and `.html`) are attached to the run as an artifact. Buttondown's API takes Markdown and is included on every plan (free to 100 subscribers, then from $9/month).

Setup:

1. Create the newsletter on Buttondown and put its username (the part after `buttondown.com/`) in `scripts/site.yaml` under `newsletter.username`. The site then shows the signup prompt and the `/newsletter` page, both framing Buttondown's embeddable form (`buttondown.com/<username>?as_embed=true`). Submitting it runs Buttondown's Cloudflare Turnstile check inside the frame, Buttondown sends the confirmation email (double opt-in) and returns, still inside the frame, to the site's bare `/newsletter/thanks` page, which tells the page around it so the popup can retire itself. (A site-owned form backed by Buttondown's API was tried and dropped: the API caps subscriber creations at 100 a day and its spam firewall refused real visitors; the hosted form has neither problem.)
2. Copy the API key from Buttondown → Settings → API and add it as the repo secret `BUTTONDOWN_API_KEY` (for the weekly send and the setup, requests and resubscribe workflows). `python -m scripts.newsletter.requests_log` (or the `newsletter-requests` workflow) lists the API requests Buttondown refused, with its reasons; `newsletter-resubscribe` re-adds addresses the firewall turned away. Buttondown double opts in (the subscriber is *unactivated* until they click the confirmation email; they appear under that filter in Buttondown → Subscribers). Buttondown's embeddable form is not used because it now answers with a Cloudflare Turnstile page instead of subscribing.
3. Run the workflow by hand once with `mode=draft` and check the draft in Buttondown. `mode=publish` (the default for manual runs too) sends it; `mode=files-only` skips Buttondown.
4. (Optional, recommended) Custom domains: `scripts/site.yaml` names a sending domain (`newsletter.damovies.org`, delegated to Buttondown with two NS records: its "managed" setup) and the From address at it; `hosting_domain` is blank, so the archive stays at buttondown.com/damovies (it would need a second subdomain, one CNAME). The `newsletter-domains` workflow sets both in Buttondown, creates the DNS records in Cloudflare when the repo secret `CLOUDFLARE_DNS_TOKEN` exists (an *Edit zone DNS* token for the zone; every record DNS-only), and reports verification; without the token it prints the records to add by hand. Re-run it after DNS propagates: once the sending domain reads `valid` it also sets the From address.
5. Run the `newsletter-setup` workflow to push the design (`scripts/newsletter/design/`: email header and footer, email CSS, archive CSS, the confirmation email) and settings (name, description, Classic template and archive theme, crimson tint, wordmark and icon from `public/newsletter/`, redirects back to `/newsletter?status=…`) to Buttondown. Re-run it after editing those files. Custom email CSS is a paid Buttondown feature; on the free plan that one group is reported as refused and everything else still applies.

The signup popup appears 30 seconds into a visit (counted from the first page, so navigating neither resets nor skips it), or at once from the header's Sign Up button. "No thanks" hides the timed popup for 60 days, a successful signup for good (`localStorage` key `dcmd.newsletter`); the button always works.

## Instagram

`python -m scripts.instagram.generate` builds the day's Instagram post from `public.screenings`, with a 9:16 copy of every image for TikTok in the folder's `tiktok/` (skip it with `--no-tiktok`): a **Pick of the Day** image, one or more **Today in DC** lineup images (six films each, a carousel of at most ten), and a caption. With `--week` it also builds **This Week in DC**: the best-scoring films of the next seven days, each on its best day. The daily set uses the same **story** style: a cover ("Movies Today in DC", or "Now Playing on Dec 15" for the next day's set) with the day's best films and their times, the pick marked, then one film per slide with the Pick of the Day first (up to 19, `lineup.max_films`; `lineup.style: list` brings back the older cards). The week and weekend carousels use the **story** style: a cover ("Movies This Week in DC" with the dates and the **weekly specials**: the films the newsletter's rule puts under Weekly Specials, long runs or films at three or more theaters, with where and how many days; `max_specials` under `week` / `weekend`, 0 for none), then one film per slide for the rest, each on its own colour, with the poster as a tilted sticker, a white band with day, theater and time, the year, director and running time, a short excerpt of the film's TMDB synopsis (fetched by its TMDB id, or a title-and-year search, and cached in `.cache/instagram/synopses/`; needs `TMDB_API_KEY`), or, when TMDB has none, of the theater's own description with its ticketing and event notes left out (`story.synopsis: theater` uses the theaters' text only), and the key facts in bold (film print, restoration, free, one day only, other days). Every slide carries the Da MoVies mark beside the handle: the DC flag with its two bars drawn as film strips (`scripts/instagram/flag.py`; `python -m scripts.instagram.flag` writes it to `templates/flag.svg`). The film slides' colours take turns through the palette, or with `shuffle: true` (the default) come in a mixed order that is the same for the same week and different the next, never the same colour twice in a row; the cover keeps the first colour. Set `style: list` under `week` or `weekend` in `config.yaml` for the six-films-per-image layout instead; the handle, colours and excerpt length are under `story`. Fonts: Limelight for the headlines (the face of the damovies.org wordmark), Fraunces, Jost and Nunito (SIL Open Font License, in `scripts/instagram/fonts/`). `--weekend` does the same for **This Weekend in DC**, Friday through Sunday (the coming weekend from Monday to Thursday; what is left of it once it has started). Each list row carries the film's poster. Images are 1080x1350 JPEGs rendered from the HTML templates in `scripts/instagram/templates/` with the bundled fonts (Archivo, IBM Plex Mono, Nunito, Fraunces, Jost; SIL Open Font License, texts in `scripts/instagram/fonts/`).

```bash
pip install -e ".[instagram]" && python -m playwright install chromium   # once
python -m scripts.instagram.generate --week --weekend   # today, plus the week and the weekend → out/instagram/<date>/
python -m scripts.instagram.generate --days-ahead 1     # tomorrow, headed "Now playing on <date>" → out/instagram/<tomorrow>/
python -m scripts.instagram.generate --date 2026-11-27  # another day
python -m scripts.instagram.generate --pick "The Third Man" --pick-theater afi-silver
python -m scripts.instagram.generate --no-posters       # the layouts without posters
```

It needs `SUPABASE_URL` and `SUPABASE_ANON_KEY` (in `.env` or the environment); it only reads. The output folder holds `01-pick.jpg`, `02-today.jpg` …, `caption.txt`, `week-01.jpg` …, `week-caption.txt`, `weekend-01.jpg` …, `weekend-caption.txt`, `post.json` (what was chosen and why) and the HTML each image was rendered from.

`.github/workflows/instagram.yml` runs this every morning (12:23 UTC) for the day, the weekend, the week and the next day, then `python -m scripts.instagram.export` puts all four sets on **damovies.org/instagram**, where anyone can save the images (choosing Instagram 4:5 or TikTok 9:16) and copy the captions (the page is not linked from the site's menu and is marked noindex). On an iPhone the page's buttons open the share sheet, whose "Save Image" puts the files in Photos; a plain download there would go to the Files app. On Android and desktop the buttons are download links. The files live in a public Supabase Storage bucket named `instagram`, created on the first run; folders older than 30 days are removed. The same files are kept as the run's `instagram` artifact. Nothing is posted to Instagram; that is done by hand. If a day is skipped, the page keeps the previous post and says it is out of date. The next day's set is built from today's listings and rebuilt the next morning.

- **No invented showtimes.** Every title, year, director, theater, time and badge comes from a row or from `theaters.yaml`; a missing year or director is left off. If the day has no screenings, or today's rows were last refreshed more than `max_data_age_hours` ago, nothing is generated and the log says why.
- **Accent color.** `colors.accent` in `scripts/instagram/config.yaml` (the other four colors are beside it).
- **Lineup rule.** `lineup.include` in the same file: a film is listed when it is an older film, a film print, a restoration (only when the theater's own text says so), one-night-only, or free. Films under an hour are left out, and first-run showtimes at the chains never qualify.
- **Choosing the week's films.** A week or weekend carousel lists the weekly specials on its cover (the newsletter's rule: a run of 4+ days or 3+ theaters), then gives a slide to the best-scoring of the other films that meet the lineup rule on any day of the span, each once on its best day (the pick weights above), up to `max_films`, in date order. To change which films get a slide: `exclude` under `lineup` in `config.yaml` keeps titles out of every set for good (e.g. `"*secret movie*"`); `week:` / `weekend:` in `scripts/instagram/overrides.yaml`, keyed by the carousel's first day, take `include` (a slide whatever the rule says, ahead of the rest) and `exclude` (no slide, off the cover); and the `instagram` workflow's `include` / `exclude` inputs do the same for one run (titles separated by `;`). Titles ignore case and punctuation; `*part*` matches part of a title. Each run logs the runners-up (qualified but did not fit) and lists them in `post.json`.
- **Week and weekend rule.** `week` and `weekend` in the same file: how many days and films. A film listed on several days appears once, on its highest-scoring day.
- **Pick rule.** `pick.weights`: the listed film with the highest total wins (one-night-only 5, film print 4, restoration 3, older film 2, series 1, repertory house 1, free 1). Sold-out shows are skipped. "One night only" means no other day from a week back to two weeks ahead, and shows as a "Today only" badge.
- **Manual pick.** `--pick "Title"` for one run, or a dated entry in `scripts/instagram/overrides.yaml` for the scheduled one. A title that is not in the day's lineup is ignored with a warning.
- **Posters.** The TMDB poster the site already matched, fetched at 780 px for the pick and 342 px for the list rows, and cached in `.cache/instagram/posters/`; a film without one is searched by title and year when `TMDB_API_KEY` is set. No match gives the pick its typographic layout and a list row the title's first letter. The caption carries "Posters: TMDB".

### Posting (not switched on)

No workflow posts. `python -m scripts.instagram.post` is in the repo for later: it uploads the day's JPEGs to a public Supabase Storage bucket named `instagram` and publishes them as one carousel through the Instagram API with Instagram Login (`graph.instagram.com`), and `--dry-run` prints what it would do and changes nothing. It needs `INSTAGRAM_ACCESS_TOKEN` (a 60-day token with `instagram_business_content_publish`, from a Meta developer app with the account added; `python -m scripts.instagram.token --print` renews it) plus `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, in the environment or `.env`. To automate it, add a step running it to `instagram.yml`.

## Local development

### Frontend

```bash
bun install
cp .env.example .env  # fill in Supabase URL + anon key
bun run dev           # http://localhost:5173
bun run test          # unit tests (Vitest)
bun run lint
bun run build         # production build → dist/
```

### Ingestion

```bash
python3 -m venv venv
source venv/bin/activate
pip install -e ".[dev]"
pytest tests/ -v
python -m scripts.data_import.suns.run --dry-run            # fetch + parse, write nothing
python -m scripts.data_import.afisilver.run --dry-run --limit 10
python -m scripts.enrich.tmdb --dry-run                     # needs TMDB_API_KEY
python -m scripts.newsletter.publish --start 2026-10-16 --out out --no-send   # write the issue, don't post
python -m scripts.newsletter.publish --edition week --start 2026-10-19 --out out --no-send   # the Sunday issue
```

Dry runs need no Supabase credentials. Real runs need `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env`.

### Adding a theater

1. Add the venue to `scripts/theaters.yaml` (slug, address, area, website). If an existing scraper covers it (another Alamo, another Landmark, a museum in the Smithsonian feed), map it there and you are done.
2. Otherwise create `scripts/data_import/<key>/run.py` with a `SourceBase` subclass: `fetch()` returns raw rows, `extract()` turns each into a payload with `title`, `start_at` (ISO 8601 with offset), `theater` (the slug) and whatever else the listing offers (`film_year`, `director`, `runtime_min`, `format`, `series`, `url`, `cost_text`). Set `lists_full_schedule = True` when every run sees the theater's whole upcoming schedule so vanished showtimes get pruned.
3. Add an entry to `scripts/sources.yaml` and the key to the `matrix.source` list in `.github/workflows/ingest.yml`.
4. Save a trimmed real response under `tests/fixtures/<key>/` and write a parser test (see `tests/data_import/`).

## Deploy

- **Database**: create a Supabase project and apply `supabase/migrations/` in order (SQL editor or `supabase db push`).
- **Frontend**: Cloudflare Worker `dc-movie-digest` (`worker/index.ts` in front of the static build, SPA fallback; config in `wrangler.jsonc`). `.github/workflows/deploy.yml` builds and deploys on every push to `main`. Required repo secrets: `CLOUDFLARE_API_TOKEN` (Account API token with the *Edit Cloudflare Workers* template), `CLOUDFLARE_ACCOUNT_ID`, plus `SUPABASE_URL` and `SUPABASE_ANON_KEY` (inlined into the bundle as `VITE_*`, and uploaded as Worker secrets of the same names, which the Worker uses for screening metadata and the sitemap; without them those pages still serve, with generic metadata). To deploy by hand: `wrangler login` then `bun run deploy`. To run the Worker locally against the production build: `bun run build && bunx wrangler dev --var SUPABASE_URL:… --var SUPABASE_ANON_KEY:…` (or put the two in an untracked `.dev.vars`). Add a custom domain under `routes` in `wrangler.jsonc` once a zone exists in the deploy account. The old name, dcmoviedigest.com (and www), is attached the same way and answered with a permanent redirect to the same path and query on damovies.org (`REDIRECT_HOSTS` in `worker/index.ts`); its zone must be in the deploy account too, or the deploy fails.
- **Ingestion**: `.github/workflows/ingest.yml` runs daily at 09:00 UTC. Required repo secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`; optional `TMDB_API_KEY` for enrichment. Run it by hand with `workflow_dispatch` (`source=suns`, `dry_run=true`) to check the pipeline before the first cron. If GitHub disables the schedule after inactivity, re-enable it under Actions → ingest.

## Attribution

Showtimes belong to the theaters. Posters and film details may come from [TMDB](https://www.themoviedb.org/); this project uses the TMDB API but is not endorsed or certified by TMDB.

## License

Not yet licensed. Add a `LICENSE` file before making the repo public.
