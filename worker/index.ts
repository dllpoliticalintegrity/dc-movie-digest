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
import { routeMeta, screeningMeta, type PageMeta } from '../src/lib/seo'
import { movieTheaterLd, screeningEventLd, type JsonLd } from '../src/lib/jsonld'
import { specialsOrFilter } from '../src/lib/specials'
import { REGISTRY, SOURCES } from './registry'
import { applyBody, applyMeta } from './html'
import { renderBody, type BodyInput } from './body'
import { dcMidnight, localDateKey } from '../src/lib/dates'
import { dbFromEnv, fetchBetween, fetchScreening, fetchUpcomingAt, fetchUpcomingStubs, type Db } from './supabase'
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
  db ? fetchBetween(db, from, to, { theaters, specialsOr: specialsOrFilter(multiplexes()) }) : Promise.resolve([])

/** The first of the month after YYYY-MM. */
function nextMonth(yyyymm: string): string {
  const [y, m] = yyyymm.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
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
    const m = screeningMeta(row, REGISTRY)
    return { meta: m, jsonLd: [screeningEventLd(row, REGISTRY)], body: { kind: 'screening', meta: m, screening: row } }
  }

  const [, head, arg] = url.pathname.replace(/\/+$/, '').split('/')
  switch (head ?? '') {
    case '':
    case 'posters': {
      const from = arg ? dcMidnight(arg) : now
      return { meta, jsonLd: [], body: { kind: 'films', meta, screenings: await listed(db, from, new Date(from.getTime() + 7 * DAY)) } }
    }
    case 'week': {
      const from = arg ? dcMidnight(arg) : now
      return { meta, jsonLd: [], body: { kind: 'days', meta, screenings: await listed(db, from, new Date(from.getTime() + 7 * DAY)) } }
    }
    case 'calendar':
    case 'month': {
      const month = arg ?? localDateKey(now.toISOString()).slice(0, 7)
      const screenings = await listed(db, dcMidnight(`${month}-01`), dcMidnight(`${nextMonth(month)}-01`))
      return { meta, jsonLd: [], body: { kind: 'films', meta, screenings } }
    }
    case 'theaters':
    case 'map': {
      const theater = arg ? REGISTRY.theaters.find(t => t.slug === arg) : undefined
      if (!theater) return { meta, jsonLd: [], body: { kind: 'theaters', meta } }
      const upcoming = db ? await fetchUpcomingAt(db, theater.slug, now) : []
      return { meta, jsonLd: [movieTheaterLd(theater, upcoming, REGISTRY)], body: { kind: 'theater', meta, theater, upcoming } }
    }
    case 'areas': {
      const area = arg ? REGISTRY.areas.find(a => a.slug === arg) : undefined
      if (!area) return { meta, jsonLd: [], body: { kind: 'areas', meta } }
      const theaters = REGISTRY.theaters.filter(t => t.area === area.slug).map(t => t.slug)
      const upcoming = await listed(db, now, new Date(now.getTime() + 14 * DAY), theaters)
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
  const stubs = db ? await fetchUpcomingStubs(db, specialsOrFilter(multiplexes()), new Date()) : []
  return new Response(renderSitemap(sitemapUrls(REGISTRY, stubs)), {
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' },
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
    if (url.pathname === '/sitemap.xml') return sitemap(env)
    if (looksLikeFile(url.pathname)) return env.ASSETS.fetch(request)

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
