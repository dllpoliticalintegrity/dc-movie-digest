import type { ScreeningRow } from './supabase-types'
import type { FilmDay } from './films'

/**
 * Images that appear on more than one film: a venue's logo or a generic header
 * standing in for a poster (the Packard Campus sends its own logo with every film).
 */
export function sharedImages(rows: Pick<ScreeningRow, 'title' | 'poster_url'>[]): Set<string> {
  const titles = new Map<string, Set<string>>()
  for (const r of rows) {
    if (!r.poster_url) continue
    const set = titles.get(r.poster_url) ?? new Set<string>()
    set.add(r.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim())
    titles.set(r.poster_url, set)
  }
  return new Set(Array.from(titles).filter(([, t]) => t.size > 1).map(([url]) => url))
}

/**
 * Poster candidates for a film, best first: the TMDB poster from enrichment,
 * then TMDB images a theater supplied, then the theater's own artwork (most
 * used first). Images shared across films are skipped.
 */
export function posterCandidates(film: FilmDay, shared: ReadonlySet<string> = new Set()): string[] {
  const out: string[] = []
  const add = (u: string | null | undefined) => { if (u && !shared.has(u) && !out.includes(u)) out.push(u) }
  for (const s of film.showtimes) add(s.tmdb_poster)
  const counts = new Map<string, number>()
  for (const s of film.showtimes) if (s.poster_url) counts.set(s.poster_url, (counts.get(s.poster_url) ?? 0) + 1)
  const ranked = Array.from(counts).sort((a, b) => b[1] - a[1]).map(([u]) => u)
  for (const u of ranked) if (u.includes('image.tmdb.org')) add(u)
  for (const u of ranked) add(u)
  return out
}
