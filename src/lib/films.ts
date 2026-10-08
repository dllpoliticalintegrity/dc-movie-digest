import type { ScreeningRow } from './supabase-types'
import { localDateKey } from './dates'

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
