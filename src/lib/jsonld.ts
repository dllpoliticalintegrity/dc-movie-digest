/**
 * schema.org structured data for the pages that describe one thing: a
 * screening (ScreeningEvent, with its Movie and MovieTheater), a theater
 * (MovieTheater with its upcoming events) and, on the home page, the site
 * itself (WebSite and Organization). The Worker writes it into the HTML
 * head, so crawlers get it without running the app.
 */
import type { SeoRegistry, SeoScreening, SeoTheater } from './seo'
import { formatLabel } from './formats'
import { dcIso } from './dates'
import type { Film, FilmDetails, FilmFacts } from './filmPages'
import { theaterAbout } from './theaterInfo'

export type JsonLd = Record<string, unknown>

/** "8633 Colesville Rd, Silver Spring, MD 20910" → a PostalAddress; anything else → the string itself. */
export function postalAddress(address: string): JsonLd | string {
  const m = /^(.+?),\s*([^,]+?),\s*([A-Z]{2})\s+(\d{5}(?:-\d{4})?)$/.exec(address.trim())
  if (!m) return address
  return { '@type': 'PostalAddress', streetAddress: m[1], addressLocality: m[2], addressRegion: m[3], postalCode: m[4], addressCountry: 'US' }
}

const site = (reg: SeoRegistry) => reg.site.url.replace(/\/+$/, '')

function theaterNode(t: SeoTheater, reg: SeoRegistry): JsonLd {
  const node: JsonLd = {
    '@type': 'MovieTheater',
    name: t.name,
    address: postalAddress(t.address),
    url: `${site(reg)}/theaters/${t.slug}`,
    sameAs: t.url,
  }
  if (t.lat !== undefined && t.lng !== undefined) node.geo = { '@type': 'GeoCoordinates', latitude: t.lat, longitude: t.lng }
  return node
}

/**
 * "Jason Hand, Fawn Veerasunthorn" → two Person nodes; one name → one node.
 * Splits on commas, "&" and "and", keeping suffixes such as "Jr." with the
 * name before them.
 */
export function directorLd(director: string): JsonLd | JsonLd[] {
  const names: string[] = []
  for (const part of director.split(/\s*(?:,|&|\band\b)\s*/)) {
    const name = part.trim()
    if (!name) continue
    if (names.length && /^(?:jr|sr|ii|iii|iv)\.?$/i.test(name)) names[names.length - 1] += `, ${name}`
    else names.push(name)
  }
  const people = (names.length ? names : [director.trim()]).map(name => ({ '@type': 'Person', name }))
  return people.length === 1 ? people[0] : people
}

/** The poster, from TMDB at 780 pixels wide: search engines want event images of at least 720, and the site's own are 342. */
function posterUrl(s: Pick<SeoScreening, 'tmdb_poster' | 'poster_url'>): string | null {
  const url = s.tmdb_poster || s.poster_url
  return url ? url.replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)w\d+\//, '$1w780/') : null
}

/** "Virtual Artist Talk: …": an online program, which is not an event at the theater. */
export const isOnlineOnly = (s: Pick<SeoScreening, 'title'>): boolean =>
  /^(?:virtual|online)\b.*\b(?:talk|lecture|discussion|conversation|program|event|screening|tour|workshop)\b/i.test(s.title.trim())

/** Price and availability as the theater words them: "Free…" is 0, "$13" is 13, "Sold out" is sold out; anything else says neither. */
function offerFacts(cost: string | null): JsonLd {
  if (!cost) return {}
  const text = cost.trim()
  if (/^sold out\b/i.test(text)) return { availability: 'https://schema.org/SoldOut' }
  const price = /^free\b/i.test(text) ? '0' : /^\$(\d+(?:\.\d{2})?)$/.exec(text)?.[1]
  return price === undefined ? {} : { price, priceCurrency: 'USD' }
}

function movieNode(s: Pick<SeoScreening, 'title' | 'film_year' | 'director' | 'runtime_min' | 'tmdb_poster' | 'poster_url'>): JsonLd {
  const movie: JsonLd = { '@type': 'Movie', name: s.title }
  if (s.film_year) movie.dateCreated = String(s.film_year)
  if (s.director) movie.director = directorLd(s.director)
  if (s.runtime_min) movie.duration = `PT${s.runtime_min}M`
  const poster = posterUrl(s)
  if (poster) movie.image = poster
  return movie
}

/** The film a film page is about. Its screenings are events on their own pages. */
export function movieLd(film: Film<FilmDetails>, facts: FilmFacts<FilmDetails>, reg: SeoRegistry): JsonLd {
  const node: JsonLd = {
    '@context': 'https://schema.org',
    ...movieNode({ title: film.title, film_year: film.film_year, director: facts.director, runtime_min: facts.runtime_min, tmdb_poster: facts.poster, poster_url: null }),
    url: `${site(reg)}/films/${film.slug}`,
  }
  if (facts.description) node.description = facts.description
  return node
}

/** One screening as a ScreeningEvent. `theater` may be missing for a slug the registry no longer has. */
export function screeningEventLd(s: SeoScreening & { url?: string | null; end_at?: string | null }, reg: SeoRegistry, withContext = true): JsonLd {
  const theater = reg.theaters.find(t => t.slug === s.theater)
  const node: JsonLd = {
    ...(withContext ? { '@context': 'https://schema.org' } : {}),
    '@type': 'ScreeningEvent',
    name: `${s.title}${s.film_year ? ` (${s.film_year})` : ''}`,
    startDate: dcIso(s.start_at),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: `${site(reg)}/screening/${s.id}`,
    workPresented: movieNode(s),
    location: theater ? theaterNode(theater, reg) : { '@type': 'MovieTheater', name: s.theater },
  }
  if (s.end_at) node.endDate = dcIso(s.end_at)
  const poster = posterUrl(s)
  if (poster) node.image = poster
  if (s.description) node.description = s.description
  if (s.series) node.superEvent = { '@type': 'EventSeries', name: s.series }
  const format = formatLabel(s.format)
  if (format) node.videoFormat = format
  if (s.cost_text && /\bfree\b/i.test(s.cost_text)) node.isAccessibleForFree = true
  if (s.url) node.offers = { '@type': 'Offer', url: s.url, ...offerFacts(s.cost_text), ...(s.cost_text ? { description: s.cost_text } : {}) }
  return node
}

/** A theater with its upcoming screenings as events. */
export function movieTheaterLd(t: SeoTheater, upcoming: Array<SeoScreening & { url?: string | null; end_at?: string | null }>, reg: SeoRegistry): JsonLd {
  const node: JsonLd = { '@context': 'https://schema.org', ...theaterNode(t, reg) }
  const about = theaterAbout(t)
  if (about) node.description = about
  const events = upcoming.filter(s => !isOnlineOnly(s))
  if (events.length) node.event = events.map(s => screeningEventLd(s, reg, false))
  return node
}

/** The site and who publishes it, for the home page: the name search results show, the logo and the accounts elsewhere. */
export function siteLd(reg: SeoRegistry): JsonLd[] {
  const { name, alternate_names: also, profiles } = reg.site
  const url = `${site(reg)}/`
  return [
    { '@context': 'https://schema.org', '@type': 'WebSite', name, ...(also?.length ? { alternateName: also } : {}), url },
    { '@context': 'https://schema.org', '@type': 'Organization', name, url, logo: `${site(reg)}/icon-512.png`, ...(profiles?.length ? { sameAs: profiles } : {}) },
  ]
}

/** JSON for a <script type="application/ld+json"> body: no "</script>" can escape it. */
export function jsonLdScript(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
