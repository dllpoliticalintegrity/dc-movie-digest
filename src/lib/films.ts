import type { ScreeningRow } from './supabase-types'
import { localDateKey } from './dates'
import { FILM_GAUGES } from './formats'

/** A film with its showtimes on one day, across theaters. */
export type FilmDay = {
  key: string
  title: string
  film_year: number | null
  director: string | null
  runtime_min: number | null
  showtimes: ScreeningRow[]
}

export function filmKey(s: Pick<ScreeningRow, 'title' | 'film_year'>): string {
  const t = s.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  return `${t}|${s.film_year ?? ''}`
}

/** Group screenings by film (title + year), each with its showtimes sorted by time. */
export function groupByFilm(rows: ScreeningRow[]): FilmDay[] {
  const map = new Map<string, FilmDay>()
  for (const s of rows) {
    const key = filmKey(s)
    let film = map.get(key)
    if (!film) {
      film = { key, title: s.title, film_year: s.film_year, director: s.director, runtime_min: s.runtime_min, showtimes: [] }
      map.set(key, film)
    }
    film.director ??= s.director
    film.runtime_min ??= s.runtime_min
    film.film_year ??= s.film_year
    film.showtimes.push(s)
  }
  const films = Array.from(map.values())
  for (const f of films) f.showtimes.sort((a, b) => a.start_at.localeCompare(b.start_at))
  // earliest showtime first, then title
  films.sort((a, b) => a.showtimes[0].start_at.localeCompare(b.showtimes[0].start_at) || a.title.localeCompare(b.title))
  return films
}

/** Screenings bucketed onto the viewer's local calendar day ('YYYY-MM-DD'). */
export function groupByDay(rows: ScreeningRow[]): Record<string, ScreeningRow[]> {
  const map: Record<string, ScreeningRow[]> = {}
  for (const s of rows) (map[localDateKey(s.start_at)] ??= []).push(s)
  for (const k in map) map[k].sort((a, b) => a.start_at.localeCompare(b.start_at))
  return map
}

export function filmTitle(s: Pick<ScreeningRow, 'title' | 'film_year'>): string {
  return s.film_year ? `${s.title} (${s.film_year})` : s.title
}

/**
 * How strongly a film belongs on a repertory calendar: a film print
 * (35/70/16mm) outranks everything, then an older film (a rerelease), then a
 * screening that is part of a named series.
 */
export function filmScore(f: FilmDay, currentYear: number): number {
  let score = 0
  if (f.showtimes.some(s => s.format !== null && FILM_GAUGES.has(s.format))) score += 4
  if (f.film_year !== null && f.film_year <= currentYear - 2) score += 2
  if (f.showtimes.some(s => s.series)) score += 1
  return score
}

/**
 * The `n` highest-ranked films of a day, returned in the order given (which is
 * chronological for groupByFilm output). Ties go to the earlier film.
 */
export function topFilms(films: FilmDay[], n: number, now: Date = new Date()): FilmDay[] {
  if (films.length <= n) return films
  const year = now.getFullYear()
  return films
    .map((film, i) => ({ film, i, score: filmScore(film, year) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, n)
    .sort((a, b) => a.i - b.i)
    .map(r => r.film)
}
