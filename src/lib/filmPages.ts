/**
 * One page per film: /films/<title>-<year>. The database has no films, only
 * screenings, so a film is the group of screenings that share a title and
 * year (or a TMDB id), and its address is worked out from them. Shared by the
 * Worker and the app, so a link written by one is understood by the other.
 *
 * Pure: the database comes in as a `FilmFetcher`.
 */
import { DC_TIMEZONE, dcMidnight, isPast, localDateKey } from './dates'
import { formatLabel } from './formats'
import type { ScreeningRow } from './supabase-types'

export type FilmFields = Pick<ScreeningRow, 'title' | 'film_year' | 'tmdb_id'>
export type FilmDetails = FilmFields & Pick<ScreeningRow, 'director' | 'runtime_min' | 'format' | 'description' | 'start_at' | 'theater' | 'poster_url' | 'tmdb_poster'>

export type Film<T> = {
  /** the film's address under /films/; null for a title with no Latin letters or digits */
  slug: string | null
  /** every address that means this film: one per spelling and year its listings use */
  aliases: Set<string>
  title: string
  film_year: number | null
  rows: T[]
}

// ---------- titles ----------

const VERSION = '(?:digital|subtitled|dubbed|subbed|35mm|70mm|imax(?: 70mm)?|open caption(?:s|ed)?|sensory friendly(?: screening)?)'
const VERSION_NOTES: RegExp[] = [
  new RegExp(`\\s*[([]\\s*(${VERSION})\\s*[)\\]]\\s*$`, 'i'),
  /\s*[:/|–—-]\s*(sensory friendly(?: screening)?)\s*$/i,
  /\s*[:–—-]\s*(the imax(?: 70mm)? experience)®?\s*$/i,
  // the repeat broadcast of an opera or play: "The Metropolitan Opera: Tosca Encore"
  /\s+(encore)\s*$/i,
]
const isBroadcast = (title: string) => title.includes(':')

/** "Perfect Blue (Subtitled)" → the film's own title and the note on this version of it. */
export function splitTitle(title: string): { title: string; note: string | null } {
  let rest = title.trim()
  const notes: string[] = []
  for (let found = true; found;) {
    found = false
    for (const re of VERSION_NOTES) {
      const m = re.exec(rest)
      if (!m || m.index === 0 || (/^encore$/i.test(m[1]) && !isBroadcast(rest))) continue
      notes.unshift(m[1].toLowerCase().replace(/\bimax\b/g, 'IMAX'))
      rest = rest.slice(0, m.index)
      found = true
    }
  }
  return { title: rest, note: notes.join(', ') || null }
}

const LETTERS: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' }

/** "Amélie & Co." → "amelie-co": lower-case Latin letters and digits, everything between them a dash. */
export function slugify(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[ßæœøłđðþı]/g, c => LETTERS[c])
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

const withYear = (base: string, year: number | null) => (year ? `${base}-${year}` : base)
const tmdbId = (s: Pick<FilmFields, 'tmdb_id'>) => ((s.tmdb_id ?? 0) > 0 ? s.tmdb_id : null)

// ---------- grouping ----------

/** The most frequent value; ties go to the one seen first. */
function mostCommon<V>(values: V[]): V | null {
  const counts = new Map<V, number>()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  let best: V | null = null
  let n = 0
  for (const [v, c] of counts) if (c > n) { best = v; n = c }
  return best
}

const shouting = (t: string) => t === t.toUpperCase() && /[A-Z]{4}/.test(t)

function displayTitle(rows: FilmFields[]): string {
  const titles = rows.map(r => splitTitle(r.title).title)
  const calm = titles.filter(t => !shouting(t))
  return mostCommon(calm.length ? calm : titles) ?? ''
}

type Listing<T> = { base: string; year: number | null; rows: T[]; ids: Set<number> }

/**
 * Screenings grouped into films, busiest first. A listing with no year joins
 * the busiest dated listing of the same title; the same title a year apart is
 * one film (theaters disagree on the year), unless TMDB says otherwise; and
 * listings matched to the same TMDB film are one film whatever they are called.
 *
 * The address must not depend on how many showtimes each spelling happens to
 * have today, so it is the shortest spelling with the earliest year.
 */
export function groupFilms<T extends FilmFields>(rows: T[]): Film<T>[] {
  const listings = new Map<string, Listing<T>>()
  for (const row of rows) {
    const { title } = splitTitle(row.title)
    // a title in another script has no address of its own, but is still one film
    const base = slugify(title)
    const key = `${base || title.trim()}|${row.film_year || ''}`
    let l = listings.get(key)
    if (!l) listings.set(key, l = { base, year: row.film_year || null, rows: [], ids: new Set() })
    l.rows.push(row)
    const id = tmdbId(row)
    if (id) l.ids.add(id)
  }

  const byBase = new Map<string, Listing<T>[]>()
  for (const [key, l] of listings) {
    const base = key.slice(0, key.lastIndexOf('|'))
    byBase.set(base, [...(byBase.get(base) ?? []), l])
  }
  const films: Listing<T>[][] = []
  for (const same of byBase.values()) {
    const dated = same.filter(l => l.year).sort((a, b) => a.year! - b.year!)
    const groups: Listing<T>[][] = []
    for (const l of dated) {
      const prev = groups[groups.length - 1]
      const last = prev?.[prev.length - 1]
      const conflict = last && last.ids.size > 0 && l.ids.size > 0 && ![...l.ids].some(id => last.ids.has(id))
      if (last && l.year! - last.year! <= 1 && !conflict) prev.push(l)
      else groups.push([l])
    }
    const undated = same.filter(l => !l.year)
    if (undated.length) {
      const size = (g: Listing<T>[]) => g.reduce((n, l) => n + l.rows.length, 0)
      if (groups.length) groups.reduce((a, b) => (size(b) > size(a) ? b : a)).push(...undated)
      else groups.push(undated)
    }
    films.push(...groups)
  }

  const byId = new Map<number, Listing<T>[]>()
  const merged = new Set<Listing<T>[]>(films)
  for (const film of films) {
    for (const id of new Set(film.flatMap(l => [...l.ids]))) {
      const target = byId.get(id)
      if (target && target !== film && merged.has(film)) {
        target.push(...film)
        merged.delete(film)
        for (const l of film) for (const other of l.ids) byId.set(other, target)
      } else if (!target) byId.set(id, film)
    }
  }

  return [...merged].map(group => {
    const all = group.flatMap(l => l.rows)
    const years = group.map(l => l.year).filter((y): y is number => y !== null)
    const film_year = years.length ? Math.min(...years) : null
    const bases = [...new Set(group.map(l => l.base).filter(Boolean))].sort((a, b) => a.length - b.length || (a < b ? -1 : 1))
    return {
      slug: bases.length ? withYear(bases[0], film_year) : null,
      aliases: new Set(group.filter(l => l.base).flatMap(l => [withYear(l.base, l.year), withYear(l.base, film_year)])),
      title: displayTitle(all),
      film_year,
      rows: all,
    }
  }).sort((a, b) => b.rows.length - a.rows.length || a.title.localeCompare(b.title))
}

/** The film page's path for screenings of one film; null when the title has no address. */
export function filmPath(rows: FilmFields[]): string | null {
  const slug = rows.length ? groupFilms(rows)[0].slug : null
  return slug ? `/films/${slug}` : null
}

/** The film's page, or its first screening's when the title makes no address. */
export const filmHref = (rows: Array<FilmFields & { id: string }>): string => filmPath(rows) ?? `/screening/${rows[0].id}`

// ---------- finding a film by its address ----------

export const isFilmSlug = (s: string) => s.length <= 150 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)

const ACCENTS: Record<string, string> = {
  a: 'aàáâãäåāăą', c: 'cçćč', d: 'dďđð', e: 'eèéêëēėęě', g: 'gğģ', i: 'iìíîïīįı', l: 'lĺľł', n: 'nñńňņ',
  o: 'oòóôõöøōő', r: 'rŕř', s: 'sśşšș', t: 'tťțţ', u: 'uùúûüūůűų', y: 'yýÿ', z: 'zźżž',
}
const accented = (token: string) => token.replace(/ae|oe|ss|th|[a-z]/g, m => {
  const each = [...m].map(c => (ACCENTS[c] ? `[${ACCENTS[c]}]` : c)).join('')
  const ligature = Object.entries(LETTERS).find(([, v]) => v === m && v.length > 1)?.[0]
  return ligature ? `(${each}|${ligature})` : each
})

/** The slug's title and year: "dune-part-three-2026" → "dune-part-three", 2026. */
function parseSlug(slug: string): { base: string; year: number | null } {
  const m = /^(.+)-((?:18|19|20)\d{2})$/.exec(slug)
  return m ? { base: m[1], year: Number(m[2]) } : { base: slug, year: null }
}

/**
 * A case-insensitive pattern (Postgres and JavaScript) for the titles a slug
 * can stand for: its words in order, whatever is between them, then at most a
 * year that belongs to the title ("Blade Runner 2049") or a version note.
 */
export function titlePattern(slug: string): string {
  const { base } = parseSlug(slug)
  const gap = '[^a-z0-9]+'
  return `^[^a-z0-9]*${base.split('-').map(accented).join(gap)}` +
    `(${gap}([0-9]{4}|digital|subtitled|dubbed|subbed|35mm|70mm|imax|open|sensory|the${gap}imax|encore)([^a-z0-9].*)?)?[^a-z0-9]*$`
}

/**
 * Screenings starting in [from, to) that match the title pattern, or that are
 * of a TMDB film under some other title. Rejects when the database cannot be read.
 */
export type FilmFetcher<T> = (q: { pattern: string; tmdbId?: number; from: Date; to?: Date }) => Promise<T[]>

/** How far back a film with nothing coming up is still found. */
export const FILM_LOOKBACK_DAYS = 30
const DAY = 86_400_000

function pick<T extends FilmFields>(films: Film<T>[], slug: string): Film<T> | null {
  const exact = films.find(f => f.slug === slug) ?? films.find(f => f.aliases.has(slug))
  if (exact) return exact
  const { base, year } = parseSlug(slug)
  // the address without a year, or a year the listings have since corrected
  return films.find(f => [...f.aliases].some(a => {
    const p = parseSlug(a)
    return year === null ? p.base === slug : p.base === base && p.year !== null && Math.abs(p.year - year) <= 1
  })) ?? null
}

/** The film at /films/<slug> with all its screenings from today on, or, when there are none, those of the last month. */
export async function resolveFilm<T extends FilmDetails>(slug: string, fetchRows: FilmFetcher<T>, now: Date = new Date()): Promise<Film<T> | null> {
  if (!isFilmSlug(slug)) return null
  const pattern = titlePattern(slug)
  const today = dcMidnight(localDateKey(now.toISOString()))
  // titles are not indexed: a scan of rows the database has not touched lately can hit its time limit, and then succeeds once they are in memory
  const read: FilmFetcher<T> = q => fetchRows(q).catch(() => fetchRows(q))
  const find = async (spans: Array<{ from: Date; to?: Date }>): Promise<Film<T> | null> => {
    const all = async (q: { tmdbId?: number }) => (await Promise.all(spans.map(span => read({ pattern, ...q, ...span })))).flat()
    const rows = await all({})
    const film = pick(groupFilms(rows), slug)
    if (!film) return null
    const ids = [...new Set(film.rows.map(tmdbId).filter((id): id is number => id !== null))]
    const others = (await Promise.all(ids.map(tmdbId => all({ tmdbId })))).flat()
    return others.length ? pick(groupFilms([...rows, ...others]), slug) : film
  }
  const daysAgo = (n: number) => new Date(today.getTime() - n * DAY)
  // the past month in three parts, for the same reason
  const third = FILM_LOOKBACK_DAYS / 3
  const film = await find([{ from: today }]) ??
    await find([0, 1, 2].map(i => ({ from: daysAgo((i + 1) * third), to: daysAgo(i * third) })))
  film?.rows.sort((a, b) => a.start_at.localeCompare(b.start_at))
  return film
}

// ---------- what the page says ----------

export type FilmFacts<T> = {
  name: string
  director: string | null
  runtime_min: number | null
  /** "35mm", "IMAX": projection formats worth naming, of the screenings still to come */
  formats: string[]
  description: string | null
  poster: string | null
  /** screenings that have not started (give or take an hour), soonest first */
  upcoming: T[]
  /** theater slugs of the upcoming screenings, most showtimes first */
  theaters: Array<{ slug: string; count: number }>
}

/** Long enough to be a synopsis rather than a note such as "Free, no tickets". */
const SYNOPSIS_MIN = 80
const PLAIN_FORMATS = new Set(['dcp', 'digital', 'video'])

export function filmFacts<T extends FilmDetails>(film: Film<T>, now: Date = new Date()): FilmFacts<T> {
  const some = <V>(get: (r: T) => V | null) => mostCommon(film.rows.map(get).filter((v): v is NonNullable<typeof v> => !!v))
  const upcoming = film.rows.filter(r => !isPast(r.start_at, now)).sort((a, b) => a.start_at.localeCompare(b.start_at))
  const counts = new Map<string, number>()
  for (const r of upcoming) counts.set(r.theater, (counts.get(r.theater) ?? 0) + 1)
  const texts = film.rows.map(r => r.description?.trim() ?? '').filter(Boolean)
  const synopses = texts.filter(t => t.length >= SYNOPSIS_MIN)
  return {
    name: `${film.title}${film.film_year ? ` (${film.film_year})` : ''}`,
    director: some(r => r.director),
    runtime_min: some(r => r.runtime_min),
    formats: [...new Set(upcoming.map(r => r.format).filter((f): f is string => !!f && !PLAIN_FORMATS.has(f)))].map(f => formatLabel(f)!),
    description: mostCommon(synopses) ?? texts.sort((a, b) => b.length - a.length)[0] ?? null,
    poster: some(r => r.tmdb_poster) ?? some(r => r.poster_url),
    upcoming,
    theaters: [...counts].map(([slug, count]) => ({ slug, count })).sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug)),
  }
}

const SHORT_DAY = new Intl.DateTimeFormat('en-US', { timeZone: DC_TIMEZONE, weekday: 'short', month: 'short', day: 'numeric' })

/** "Fri, Dec 25" */
export const shortDay = (iso: string) => SHORT_DAY.format(new Date(iso))

const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`

/** "12 showtimes at 4 DC-area theaters, Fri, Dec 25 to Thu, Jan 7", or when it last played. */
export function filmRun(film: Film<FilmDetails>, facts: FilmFacts<FilmDetails>): string {
  if (!facts.upcoming.length) return `No showtimes right now. Last shown in the DC area on ${shortDay(film.rows[film.rows.length - 1].start_at)}.`
  const first = shortDay(facts.upcoming[0].start_at)
  const last = shortDay(facts.upcoming[facts.upcoming.length - 1].start_at)
  return `${plural(facts.upcoming.length, 'showtime')} at ${plural(facts.theaters.length, 'DC-area theater')}, ${first === last ? first : `${first} to ${last}`}`
}

// ---------- film pages and screening pages in search ----------

/**
 * A film with more showtimes than this is found through its film page: its
 * screening pages name that page as canonical and stay out of the sitemap,
 * because fifty near-identical pages compete with each other. A film with
 * only a few keeps them, since each is an event of its own.
 */
export const FEW_SHOWTIMES = 3

/** The span the sitemap covers, so it and the screening pages count the same showtimes. */
export const LISTED_DAYS = 30
