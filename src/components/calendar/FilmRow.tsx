import type { FilmDay } from '@/lib/films'
import type { ScreeningRow } from '@/lib/supabase-types'
import { ShowtimeChip } from './ShowtimeChip'
import { ScreeningLink } from './ScreeningLink'

/** A film on one day with all of its showtimes across theaters. */
export function FilmRow({ film, onSelect, showTheater = true }: { film: FilmDay; onSelect: (s: ScreeningRow) => void; showTheater?: boolean }) {
  const meta = [
    film.director ? `dir. ${film.director}` : null,
    film.runtime_min ? `${film.runtime_min} min` : null,
    film.showtimes[0].series ?? null,
  ].filter(Boolean).join(' · ')
  return (
    <li className="py-2">
      <div className="flex items-baseline gap-2 flex-wrap">
        <ScreeningLink s={film.showtimes[0]} onOpen={onSelect} className="font-serif text-base text-cream hover:text-marquee">{film.title}</ScreeningLink>
        {film.film_year && <span className="font-mono text-xs text-muted">{film.film_year}</span>}
        {meta && <span className="font-mono text-[10px] text-muted truncate">{meta}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5 mt-1.5">
        {film.showtimes.map(s => <ShowtimeChip key={s.id} s={s} onClick={() => onSelect(s)} showTheater={showTheater} />)}
      </div>
    </li>
  )
}
