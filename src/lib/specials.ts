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
    'format.in.(35mm,70mm,16mm,imax70)',
    `film_year.lte.${now.getFullYear() - 2}`,
  ].join(',')
}
