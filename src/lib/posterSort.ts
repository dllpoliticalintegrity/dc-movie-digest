import { filmScore, type FilmDay } from './films'

export type Sort = 'featured' | 'az' | 'most'
export const SORTS: { key: Sort; label: string }[] = [
  { key: 'featured', label: 'featured' },
  { key: 'most', label: 'most showtimes' },
  { key: 'az', label: 'a–z' },
]

/** Every showtime of the film is behind us. */
export function isOver(film: FilmDay, now: Date = new Date()): boolean {
  return film.showtimes.every(s => new Date(s.start_at).getTime() < now.getTime())
}

/**
 * Films whose showtimes have all passed go to the end, greyed on the wall;
 * within each group, "featured" puts film prints, then older films, then
 * series screenings first (like the calendar), "most" by showtime count, "az"
 * by title.
 */
export function sortFilms(films: FilmDay[], sort: Sort, now: Date = new Date()): FilmDay[] {
  const year = now.getFullYear()
  const byTitle = (a: FilmDay, b: FilmDay) => a.title.localeCompare(b.title)
  const order = (a: FilmDay, b: FilmDay) => {
    if (sort === 'az') return byTitle(a, b)
    if (sort === 'most') return b.showtimes.length - a.showtimes.length || byTitle(a, b)
    return filmScore(b, year) - filmScore(a, year) || b.showtimes.length - a.showtimes.length || byTitle(a, b)
  }
  const live = films.filter(f => !isOver(f, now)).sort(order)
  const over = films.filter(f => isOver(f, now)).sort(order)
  return [...live, ...over]
}
