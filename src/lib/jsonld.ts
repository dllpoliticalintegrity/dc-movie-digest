/**
 * schema.org structured data for the pages that describe one thing: a
 * screening (ScreeningEvent, with its Movie and MovieTheater) and a theater
 * (MovieTheater with its upcoming events). The Worker writes it into the HTML
 * head, so crawlers get it without running the app.
 */
import type { SeoRegistry, SeoScreening, SeoTheater } from './seo'
import { formatLabel } from './formats'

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

function movieNode(s: SeoScreening): JsonLd {
  const movie: JsonLd = { '@type': 'Movie', name: s.title }
  if (s.film_year) movie.dateCreated = String(s.film_year)
  if (s.director) movie.director = directorLd(s.director)
  if (s.runtime_min) movie.duration = `PT${s.runtime_min}M`
  const poster = s.tmdb_poster || s.poster_url
  if (poster) movie.image = poster
  return movie
}

/** One screening as a ScreeningEvent. `theater` may be missing for a slug the registry no longer has. */
export function screeningEventLd(s: SeoScreening & { url?: string | null; end_at?: string | null }, reg: SeoRegistry, withContext = true): JsonLd {
  const theater = reg.theaters.find(t => t.slug === s.theater)
  const node: JsonLd = {
    ...(withContext ? { '@context': 'https://schema.org' } : {}),
    '@type': 'ScreeningEvent',
    name: `${s.title}${s.film_year ? ` (${s.film_year})` : ''}`,
    startDate: s.start_at,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: `${site(reg)}/screening/${s.id}`,
    workPresented: movieNode(s),
    location: theater ? theaterNode(theater, reg) : { '@type': 'MovieTheater', name: s.theater },
  }
  if (s.end_at) node.endDate = s.end_at
  if (s.description) node.description = s.description
  if (s.series) node.superEvent = { '@type': 'EventSeries', name: s.series }
  const format = formatLabel(s.format)
  if (format) node.videoFormat = format
  if (s.cost_text && /\bfree\b/i.test(s.cost_text)) node.isAccessibleForFree = true
  if (s.url) node.offers = { '@type': 'Offer', url: s.url, ...(s.cost_text ? { description: s.cost_text } : {}) }
  return node
}

/** A theater with its upcoming screenings as events. */
export function movieTheaterLd(t: SeoTheater, upcoming: Array<SeoScreening & { url?: string | null; end_at?: string | null }>, reg: SeoRegistry): JsonLd {
  const node: JsonLd = { '@context': 'https://schema.org', ...theaterNode(t, reg) }
  if (t.notes) node.description = t.notes
  if (upcoming.length) node.event = upcoming.map(s => screeningEventLd(s, reg, false))
  return node
}

/** JSON for a <script type="application/ld+json"> body: no "</script>" can escape it. */
export function jsonLdScript(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
