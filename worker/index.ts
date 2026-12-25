/**
 * The Worker in front of the static build. Asset requests (/assets/*, the
 * favicon, images, robots.txt) never reach it (wrangler.jsonc →
 * run_worker_first). For page routes it serves the same index.html as before
 * with the route's own title, description, canonical URL, Open Graph tags and,
 * for screenings and theaters, schema.org structured data, so crawlers and
 * link previews see a real page instead of the one generic shell. Inside
 * <div id="root"> it writes the page's heading, text and links (worker/body.ts)
 * for crawlers that do not run JavaScript; the app replaces them on load.
 * It also answers /sitemap.xml from the registry and the upcoming screenings,
 * and sends www.damovies.org to the bare domain.
 */
import { filmMeta, routeMeta, screeningMeta, type PageMeta } from '../src/lib/seo'
import { isOnlineOnly, movieLd, movieTheaterLd, screeningEventLd, siteLd, type JsonLd } from '../src/lib/jsonld'
import { isListedByDefault, specialsOrFilter } from '../src/lib/specials'
import { FEW_SHOWTIMES, LISTED_DAYS, filmFacts, filmPath, resolveFilm, type Film } from '../src/lib/filmPages'
import { REGISTRY, SOURCES } from './registry'
import { applyBody, applyMeta } from './html'
import { renderBody, type BodyInput } from './body'
import { dcMidnight, isoDateString, localDateKey, startOfIsoWeek, todayStamp } from '../src/lib/dates'
import { dbFromEnv, fetchBetween, fetchScreening, fetchUpcomingAt, fetchUpcomingStubs, filmFetcher, type Db, type ScreeningLd } from './supabase'
import { renderSitemap, sitemapUrls } from './sitemap'

/** Paths with a file extension are assets; anything the asset worker has not already served gets index.html. */
const looksLikeFile = (pathname: string) => /\.[a-z0-9]{1,8}$/i.test(pathname)

/**
 * The site's old addresses (custom domains in wrangler.jsonc). Every request
 * to them is sent permanently to the same path and query on the site address,
 * so old links and search results land on damovies.org. Asset paths that skip
 * the Worker (run_worker_first) are still served as is on these hosts; only
 * pages link to them, and pages redirect.
 */
const REDIRECT_HOSTS = new Set(['dcmoviedigest.com', 'www.dcmoviedigest.com'])

function redirectToSite(url: URL): Response {
  const target = new URL(url.pathname + url.search, REGISTRY.site.url)
  return new Response(null, {
    status: 301,
    headers: { location: target.toString(), 'cache-control': 'public, max-age=86400' },
  })
}

const DAY = 86_400_000
const multiplexes = () => REGISTRY.theaters.filter(t => t.multiplex).map(t => t.slug)

type Page = { meta: PageMeta; jsonLd: JsonLd[]; body: BodyInput }

/** Screenings for a listing page: the specials at multiplexes, everything elsewhere, as the site lists by default. */
const listed = (db: Db | null, from: Date, to: Date, theaters?: string[]) =>
  db ? fetchBetween(db, from, to, { theaters, specialsOr: specialsOrFilter(multiplexes()) }) : Promise.resolve(null)

/**
 * A dated page (/week/…, /month/…, /posters/…) with nothing to list stays out
 * of the index: any date has an address, so there is no end of empty ones.
 * Null (the database could not be read) says nothing about the date.
 */
const unlessEmpty = (meta: PageMeta, dated: boolean, screenings: ScreeningLd[] | null): PageMeta =>
  dated && screenings?.length === 0 ? { ...meta, noindex: true } : meta

/** The dated address of the current week or month is the same page as the undated one: name that one as canonical. */
const canonicalAt = (meta: PageMeta, path: string): PageMeta => ({ ...meta, canonical: `${REGISTRY.site.url.replace(/\/+$/, '')}${path}` })

const isThisWeek = (isoDate: string, now: Date) =>
  isoDateString(startOfIsoWeek(new Date(`${isoDate}T00:00:00Z`))) === isoDateString(startOfIsoWeek(todayStamp(now)))

/** The first of the month after YYYY-MM. */
function nextMonth(yyyymm: string): string {
  const [y, m] = yyyymm.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

/** Theaters whose schedule runs to hundreds of showtimes send this many as events: enough to say what is on. */
const MAX_EVENTS = 50

/** The film at /films/<slug>: undefined when the database could not be read, null when there is no such film. */
async function findFilm(db: Db | null, slug: string, now: Date): Promise<Film<ScreeningLd> | null | undefined> {
  if (!db) return undefined
  try {
    return await resolveFilm(slug, filmFetcher(db), now)
  } catch {
    return undefined
  }
}

async function filmPage(meta: PageMeta, slug: string, db: Db | null, now: Date): Promise<Page> {
  const film = await findFilm(db, slug, now)
  if (!film) {
    // a failed lookup says nothing about the film: ask crawlers to come back
    const m: PageMeta = film === null
      ? { ...meta, title: `Film not found | ${REGISTRY.site.name}`, description: 'No showtimes for a film by that name around Washington, DC in the last month or coming up.', noindex: true, status: 404 }
      : { ...meta, status: db ? 503 : 200 }
    return { meta: m, jsonLd: [], body: { kind: 'text', meta: m } }
  }
  const facts = filmFacts(film, now)
  const m = filmMeta(film, facts, REGISTRY)
  return { meta: m, jsonLd: [movieLd(film, facts, REGISTRY)], body: { kind: 'film', meta: m, film, facts } }
}

/**
 * Whether an upcoming screening's page should name its film's page as
 * canonical, and so stay out of the index: it is one of many showtimes of the
 * film, or an ordinary showtime at a chain. The sitemap goes by the same count.
 */
async function canonicalFilm(row: ScreeningLd, db: Db, now: Date): Promise<string | null> {
  const slug = filmPath([row])?.slice('/films/'.length)
  const film = slug ? await findFilm(db, slug, now) : null
  if (!film?.slug) return null
  const until = now.getTime() + LISTED_DAYS * DAY
  const listedByDefault = film.rows.filter(r => {
    const t = new Date(r.start_at).getTime()
    return t >= now.getTime() && t < until && isListedByDefault(r, multiplexes(), now)
  })
  const many = listedByDefault.length > FEW_SHOWTIMES || !isListedByDefault(row, multiplexes(), now)
  return many ? `/films/${film.slug}` : null
}

async function page(url: URL, env: Env): Promise<Page> {
  const meta = routeMeta(url.pathname, REGISTRY)
  const db = dbFromEnv(env)
  const now = new Date()
  const text: Page = { meta, jsonLd: [], body: { kind: 'text', meta } }
  if (meta.status !== 200) return text

  if (meta.screeningId) {
    const row = db ? await fetchScreening(db, meta.screeningId) : null
    if (!row) {
      const missing = db ? { ...meta, title: `Screening not found | ${REGISTRY.site.name}`, noindex: true, status: 404 } : meta
      return { meta: missing, jsonLd: [], body: { kind: 'text', meta: missing } }
    }
    // once its day is over a screening stays readable for old links, but out of the index and no longer an event
    const past = localDateKey(row.start_at) < localDateKey(now.toISOString())
    const own = screeningMeta(row, REGISTRY)
    const filmsPage = past || !db ? null : await canonicalFilm(row, db, now)
    const m: PageMeta = past ? { ...own, noindex: true } : filmsPage ? canonicalAt(own, filmsPage) : own
    return { meta: m, jsonLd: past || isOnlineOnly(row) ? [] : [screeningEventLd(row, REGISTRY)], body: { kind: 'screening', meta: m, screening: row } }
  }

  if (meta.filmSlug) return filmPage(meta, meta.filmSlug, db, now)

  const [, head, arg] = url.pathname.replace(/\/+$/, '').split('/')
  switch (head ?? '') {
    case '':
    case 'posters': {
      const from = arg ? dcMidnight(arg) : now
      const screenings = await listed(db, from, new Date(from.getTime() + 7 * DAY))
      const m = arg && isThisWeek(arg, now) ? canonicalAt(meta, '') : unlessEmpty(meta, !!arg, screenings)
      return { meta: m, jsonLd: head ? [] : siteLd(REGISTRY), body: { kind: 'films', meta: m, screenings: screenings ?? [] } }
    }
    case 'week': {
      const from = arg ? dcMidnight(arg) : now
      const screenings = await listed(db, from, new Date(from.getTime() + 7 * DAY))
      const m = arg && isThisWeek(arg, now) ? canonicalAt(meta, '/week') : unlessEmpty(meta, !!arg, screenings)
      return { meta: m, jsonLd: [], body: { kind: 'days', meta: m, screenings: screenings ?? [] } }
    }
    case 'calendar':
    case 'month': {
      const thisMonth = localDateKey(now.toISOString()).slice(0, 7)
      const month = arg ?? thisMonth
      const screenings = await listed(db, dcMidnight(`${month}-01`), dcMidnight(`${nextMonth(month)}-01`))
      const m = arg === thisMonth ? canonicalAt(meta, '/calendar') : unlessEmpty(meta, !!arg, screenings)
      return { meta: m, jsonLd: [], body: { kind: 'films', meta: m, screenings: screenings ?? [] } }
    }
    case 'theaters':
    case 'map': {
      const theater = arg ? REGISTRY.theaters.find(t => t.slug === arg) : undefined
      if (!theater) return { meta, jsonLd: [], body: { kind: 'theaters', meta } }
      const upcoming = db ? await fetchUpcomingAt(db, theater.slug, now) : []
      return { meta, jsonLd: [movieTheaterLd(theater, upcoming.slice(0, MAX_EVENTS), REGISTRY)], body: { kind: 'theater', meta, theater, upcoming } }
    }
    case 'areas': {
      const area = arg ? REGISTRY.areas.find(a => a.slug === arg) : undefined
      if (!area) return { meta, jsonLd: [], body: { kind: 'areas', meta } }
      const theaters = REGISTRY.theaters.filter(t => t.area === area.slug).map(t => t.slug)
      const upcoming = (await listed(db, now, new Date(now.getTime() + 14 * DAY), theaters)) ?? []
      return { meta, jsonLd: [], body: { kind: 'area', meta, area, upcoming } }
    }
    case 'about':
      return { meta, jsonLd: [], body: { kind: 'about', meta, sources: SOURCES } }
    default:
      return text
  }
}

async function sitemap(env: Env): Promise<Response> {
  const db = dbFromEnv(env)
  const stubs = db ? await fetchUpcomingStubs(db, specialsOrFilter(multiplexes()), new Date(), LISTED_DAYS) : []
  return new Response(renderSitemap(sitemapUrls(REGISTRY, stubs)), {
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  })
}

/**
 * A file from the build. The asset store answers a path it does not have with
 * index.html (not_found_handling in wrangler.jsonc), so an HTML answer to a
 * file's address means there is no such file.
 */
async function file(request: Request, env: Env): Promise<Response> {
  const res = await env.ASSETS.fetch(request)
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('text/html')) return res
  return new Response(request.method === 'HEAD' ? null : 'Not found\n', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex' },
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (REDIRECT_HOSTS.has(url.hostname)) return redirectToSite(url)
    if (url.hostname.startsWith('www.')) {
      url.hostname = url.hostname.slice(4)
      return Response.redirect(url.toString(), 301)
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return env.ASSETS.fetch(request)
    if (/^\/films\/?$/.test(url.pathname)) return redirectToSite(new URL('/', url))   // the poster wall is the list of films
    if (url.pathname === '/sitemap.xml') return sitemap(env)
    if (looksLikeFile(url.pathname)) return file(request, env)

    const [shell, { meta, jsonLd, body }] = await Promise.all([
      env.ASSETS.fetch(new Request(new URL('/index.html', url), { headers: request.headers })),
      page(url, env),
    ])
    if (!shell.ok) return shell
    const html = applyBody(applyMeta(await shell.text(), meta, REGISTRY.site, jsonLd), renderBody(body, REGISTRY))
    return new Response(request.method === 'HEAD' ? null : html, {
      status: meta.status,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        // the shell changes with every deploy: let browsers revalidate
        'cache-control': 'public, max-age=0, must-revalidate',
        ...(meta.noindex ? { 'x-robots-tag': 'noindex' } : {}),
      },
    })
  },
}
