import { filmScore, type FilmDay } from './films'

export type Sort = 'featured' | 'az' | 'most'
export const SORTS: { key: Sort; label: string }[] = [
  { key: 'featured', label: 'featured' },
  { key: 'most', label: 'most showtimes' },
  { key: 'az', label: 'a–z' },
]

/** "Featured" puts film prints, then older films, then series screenings first, like the calendar. */
export function sortFilms(films: FilmDay[], sort: Sort, now: Date = new Date()): FilmDay[] {
  const year = now.getFullYear()
  const byTitle = (a: FilmDay, b: FilmDay) => a.title.localeCompare(b.title)
  const copy = [...films]
  if (sort === 'az') return copy.sort(byTitle)
  if (sort === 'most') return copy.sort((a, b) => b.showtimes.length - a.showtimes.length || byTitle(a, b))
  return copy.sort((a, b) => filmScore(b, year) - filmScore(a, year) || b.showtimes.length - a.showtimes.length || byTitle(a, b))
}
