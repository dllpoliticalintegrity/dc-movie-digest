import type { ScreeningRow } from './supabase-types'
import { FILM_GAUGES } from './formats'

/**
 * PostgREST `or` filter that keeps every non-multiplex screening and, at a
 * multiplex, only the special ones: a series (Fathom Events, re-releases,
 * repertory bookings), a film print, or a film at least two years old.
 * Shared by the browser (supabase-js `.or(...)`) and the Worker that builds
 * the sitemap (`?or=(...)`). Returns null when `multiplexes` is empty.
 */
export function specialsOrFilter(multiplexes: string[], now: Date = new Date()): string | null {
  if (multiplexes.length === 0) return null
  return [
    `theater.not.in.(${multiplexes.join(',')})`,
    'series.not.is.null',
    `format.in.(${[...FILM_GAUGES].join(',')})`,
    `film_year.lte.${now.getFullYear() - 2}`,
  ].join(',')
}

/** The same rule for a row already in hand. */
export function isListedByDefault(s: Pick<ScreeningRow, 'theater' | 'series' | 'format' | 'film_year'>, multiplexes: string[], now: Date = new Date()): boolean {
  return !multiplexes.includes(s.theater) || s.series !== null || (s.format !== null && FILM_GAUGES.has(s.format)) ||
    (s.film_year !== null && s.film_year <= now.getFullYear() - 2)
}
