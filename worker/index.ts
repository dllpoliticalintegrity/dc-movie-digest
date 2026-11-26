/**
 * The Worker in front of the static build. Asset requests (/assets/*, the
 * favicon, images, robots.txt) never reach it (wrangler.jsonc →
 * run_worker_first). For page routes it serves the same index.html as before
 * with the route's own title, description, canonical URL, Open Graph tags and,
 * for screenings and theaters, schema.org structured data, so crawlers and
 * link previews see a real page instead of the one generic shell. It also
 * answers /sitemap.xml from the registry and the upcoming screenings, and
 * serves the social images under /media/ (see `media`).
 */
import { routeMeta, screeningMeta, type PageMeta } from '../src/lib/seo'
import { movieTheaterLd, screeningEventLd, type JsonLd } from '../src/lib/jsonld'
import { specialsOrFilter } from '../src/lib/specials'
import { REGISTRY } from './registry'
import { applyMeta } from './html'
import { dbFromEnv, fetchScreening, fetchUpcomingAt, fetchUpcomingStubs } from './supabase'
import { renderSitemap, sitemapUrls } from './sitemap'

/** Paths with a file extension are assets; anything the asset worker has not already served gets index.html. */
const looksLikeFile = (pathname: string) => /\.[a-z0-9]{1,8}$/i.test(pathname)

async function pageMeta(url: URL, env: Env): Promise<{ meta: PageMeta; jsonLd: JsonLd[] }> {
  const meta = routeMeta(url.pathname, REGISTRY)
  const db = dbFromEnv(env)
  if (meta.screeningId) {
    const row = db ? await fetchScreening(db, meta.screeningId) : null
    if (!row) return { meta: db ? { ...meta, title: `Screening not found | ${REGISTRY.site.name}`, noindex: true, status: 404 } : meta, jsonLd: [] }
    return { meta: screeningMeta(row, REGISTRY), jsonLd: [screeningEventLd(row, REGISTRY)] }
  }
  const slug = /^\/theaters\/([^/]+)$/.exec(url.pathname)?.[1]
  const theater = slug ? REGISTRY.theaters.find(t => t.slug === slug) : undefined
  if (theater) {
    const upcoming = db ? await fetchUpcomingAt(db, theater.slug, new Date()) : []
    return { meta, jsonLd: [movieTheaterLd(theater, upcoming, REGISTRY)] }
  }
  return { meta, jsonLd: [] }
}

async function sitemap(env: Env): Promise<Response> {
  const db = dbFromEnv(env)
  const multiplexes = REGISTRY.theaters.filter(t => t.multiplex).map(t => t.slug)
  const stubs = db ? await fetchUpcomingStubs(db, specialsOrFilter(multiplexes), new Date()) : []
  return new Response(renderSitemap(sitemapUrls(REGISTRY, stubs)), {
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  })
}

/** A day's social images: 2026-11-26/01-pick.jpg, 2026-11-26/tiktok/week-01.jpg. Nothing else in the bucket is served here. */
const MEDIA_PATH = /^\/media\/(\d{4}-\d{2}-\d{2}\/(?:tiktok\/)?[a-z0-9-]+\.jpg)$/

/**
 * The social images from the public Supabase Storage bucket `instagram`,
 * served from damovies.org itself: TikTok fetches a post's photos only from
 * a domain the app has verified, and this is the domain that can be verified.
 * No redirect (TikTok refuses one); a missing file is a plain 404.
 */
async function media(path: string, env: Env, head: boolean): Promise<Response> {
  const base = (env.SUPABASE_URL ?? '').replace(/\/+$/, '')
  if (!base || base.includes('placeholder')) return new Response('Not found', { status: 404 })
  const upstream = await fetch(`${base}/storage/v1/object/public/instagram/${path}`, { cf: { cacheTtl: 300 } } as RequestInit)
  if (!upstream.ok || !(upstream.headers.get('content-type') ?? '').startsWith('image/jpeg')) {
    return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })
  }
  return new Response(head ? null : upstream.body, {
    headers: {
      'content-type': 'image/jpeg',
      'cache-control': 'public, max-age=300',
      ...(upstream.headers.get('content-length') ? { 'content-length': upstream.headers.get('content-length')! } : {}),
    },
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (request.method !== 'GET' && request.method !== 'HEAD') return env.ASSETS.fetch(request)
    if (url.pathname === '/sitemap.xml') return sitemap(env)
    const mediaPath = MEDIA_PATH.exec(url.pathname)?.[1]
    if (mediaPath) return media(mediaPath, env, request.method === 'HEAD')
    if (looksLikeFile(url.pathname)) return env.ASSETS.fetch(request)

    const [shell, { meta, jsonLd }] = await Promise.all([
      env.ASSETS.fetch(new Request(new URL('/index.html', url), { headers: request.headers })),
      pageMeta(url, env),
    ])
    if (!shell.ok) return shell
    const html = applyMeta(await shell.text(), meta, REGISTRY.site, jsonLd)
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
