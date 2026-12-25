/** What a theater's page says about it besides its listings. Pure, for the Worker and the app alike. */
import type { SeoTheater } from './seo'

/** The registry's own note, or, for a chain theater without one, what it is and what this page covers. */
export function theaterAbout(t: Pick<SeoTheater, 'name' | 'short_name' | 'neighborhood' | 'notes' | 'multiplex'>): string {
  if (t.notes) return t.notes
  if (!t.multiplex) return ''
  const chain = t.short_name.split(' ')[0]
  return `${t.name} is a first-run ${chain} multiplex in ${t.neighborhood}. This page lists every showtime; ` +
    'the rest of the site picks out its special screenings: re-releases, series, events and film prints.'
}

type Placed = Pick<SeoTheater, 'slug' | 'lat' | 'lng'>

/** Great-circle distance in miles; null when either has no coordinates. */
export function milesBetween(a: Placed, b: Placed): number | null {
  if (a.lat === undefined || a.lng === undefined || b.lat === undefined || b.lng === undefined) return null
  const rad = Math.PI / 180
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2
  return 2 * 3958.8 * Math.asin(Math.sqrt(h))
}

/** The closest other theaters, nearest first, within `within` miles. */
export function nearbyTheaters<T extends Placed>(t: Placed, all: T[], max = 4, within = 10): Array<{ theater: T; miles: number }> {
  return all
    .filter(o => o.slug !== t.slug)
    .map(theater => ({ theater, miles: milesBetween(t, theater) }))
    .filter((n): n is { theater: T; miles: number } => n.miles !== null && n.miles <= within)
    .sort((a, b) => a.miles - b.miles)
    .slice(0, max)
}

/** "0.4 mi" */
export const formatMiles = (miles: number): string => `${Math.max(miles, 0.1).toFixed(1)} mi`
