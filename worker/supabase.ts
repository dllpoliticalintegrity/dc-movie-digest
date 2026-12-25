/**
 * Read-only access to the screenings table through Supabase's PostgREST
 * endpoint with the anon key (the same key the browser bundle carries; row
 * level security makes the table read-only for it).
 */
import type { SeoScreening } from '../src/lib/seo'
import type { FilmFetcher, FilmFields } from '../src/lib/filmPages'

export type ScreeningLd = SeoScreening & FilmFields & { url: string | null; end_at: string | null }
export type ScreeningStub = FilmFields & { id: string }

export const SCREENING_FIELDS = 'id,title,film_year,director,runtime_min,format,series,description,start_at,end_at,theater,url,cost_text,poster_url,tmdb_poster,tmdb_id'

/** Supabase returns at most this many rows at a time. */
const PAGE = 1000

export type Db = { url: string; key: string }

export function dbFromEnv(env: { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string }): Db | null {
  const url = (env.SUPABASE_URL ?? '').replace(/\/+$/, '')
  const key = env.SUPABASE_ANON_KEY ?? ''
  return url && key && !url.includes('placeholder') ? { url, key } : null
}

/** GET /rest/v1/screenings?<query>, cached at Cloudflare's edge for `ttl` seconds. Errors yield null. */
export async function restGet<T>(db: Db, query: string, ttl: number): Promise<T[] | null> {
  try {
    const res = await fetch(`${db.url}/rest/v1/screenings?${query}`, {
      headers: { apikey: db.key, Accept: 'application/json' },
      cf: { cacheTtl: ttl, cacheEverything: true },
    } as RequestInit)
    if (!res.ok) return null
    return (await res.json()) as T[]
  } catch {
    return null
  }
}

export async function fetchScreening(db: Db, id: string): Promise<ScreeningLd | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const rows = await restGet<ScreeningLd>(db, `select=${SCREENING_FIELDS}&id=eq.${id}&limit=1`, 600)
  return rows?.[0] ?? null
}

/** Upcoming screenings at one theater, soonest first: a chain theater has some twenty a day. */
export async function fetchUpcomingAt(db: Db, theater: string, now: Date, days = 30, limit = PAGE): Promise<ScreeningLd[]> {
  const to = new Date(now.getTime() + days * 86_400_000)
  const q = `select=${SCREENING_FIELDS}&theater=eq.${encodeURIComponent(theater)}&start_at=gte.${now.toISOString()}&start_at=lt.${to.toISOString()}&order=start_at.asc,id.asc&limit=${limit}`
  return (await restGet<ScreeningLd>(db, q, 600)) ?? []
}

/** The upcoming screenings the site lists by default (multiplexes only through their specials). */
export async function fetchUpcomingStubs(db: Db, specialsOr: string | null, now: Date, days = 30, max = 5000): Promise<ScreeningStub[]> {
  const to = new Date(now.getTime() + days * 86_400_000)
  const out: ScreeningStub[] = []
  for (let offset = 0; offset < max; offset += PAGE) {
    const q = [
      'select=id,title,film_year,tmdb_id',
      `start_at=gte.${now.toISOString()}`,
      `start_at=lt.${to.toISOString()}`,
      specialsOr ? `or=(${specialsOr})` : null,
      'order=start_at.asc,id.asc',
      `limit=${PAGE}`,
      `offset=${offset}`,
    ].filter(Boolean).join('&')
    const rows = await restGet<ScreeningStub>(db, q, 3600)
    if (!rows) break
    out.push(...rows)
    if (rows.length < PAGE) break
  }
  return out
}

/**
 * Screenings starting in [from, to), soonest first, for the page body the
 * Worker writes: optionally only at `theaters`, and only the specials at
 * multiplexes (`specialsOr`, as the site lists by default). At most `max`.
 * Null when the database could not be read, so an outage is not taken for an
 * empty week.
 */
export async function fetchBetween(
  db: Db,
  from: Date,
  to: Date,
  { theaters, specialsOr = null, max = 3000 }: { theaters?: string[]; specialsOr?: string | null; max?: number } = {},
): Promise<ScreeningLd[] | null> {
  if (theaters && theaters.length === 0) return []
  const out: ScreeningLd[] = []
  for (let offset = 0; offset < max; offset += PAGE) {
    const q = [
      `select=${SCREENING_FIELDS}`,
      theaters ? `theater=in.(${theaters.map(encodeURIComponent).join(',')})` : null,
      `start_at=gte.${from.toISOString()}`,
      `start_at=lt.${to.toISOString()}`,
      specialsOr ? `or=(${specialsOr})` : null,
      'order=start_at.asc,id.asc',
      `limit=${Math.min(PAGE, max - offset)}`,
      `offset=${offset}`,
    ].filter(Boolean).join('&')
    const rows = await restGet<ScreeningLd>(db, q, 600)
    if (!rows) {
      if (offset === 0) return null
      break
    }
    out.push(...rows)
    if (rows.length < PAGE) break
  }
  return out
}

/** The most screenings of one film to read: a blockbuster's fortnight at every chain theater. */
const MAX_FILM_ROWS = 5000

/** One film's screenings by title or TMDB id (see resolveFilm). Throws when the database could not be read. */
export const filmFetcher = (db: Db): FilmFetcher<ScreeningLd> => async ({ pattern, tmdbId, from, to }) => {
  const match = encodeURIComponent(pattern)
  const out: ScreeningLd[] = []
  for (let offset = 0; offset < MAX_FILM_ROWS; offset += PAGE) {
    const q = [
      `select=${SCREENING_FIELDS}`,
      tmdbId ? `tmdb_id=eq.${tmdbId}&title=not.imatch.${match}` : `title=imatch.${match}`,
      `start_at=gte.${from.toISOString()}`,
      to ? `start_at=lt.${to.toISOString()}` : null,
      'order=start_at.asc,id.asc',
      `limit=${PAGE}`,
      `offset=${offset}`,
    ].filter(Boolean).join('&')
    const rows = await restGet<ScreeningLd>(db, q, 600)
    if (!rows) throw new Error('screenings could not be read')
    out.push(...rows)
    if (rows.length < PAGE) break
  }
  return out
}
