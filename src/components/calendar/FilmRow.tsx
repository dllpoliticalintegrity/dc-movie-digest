import type { FilmDay } from '@/lib/films'
import type { ScreeningRow } from '@/lib/supabase-types'
import { PosterThumb } from '@/components/posters/PosterThumb'
import { useIsPhone } from '@/hooks/useIsPhone'
import { Showtimes } from './Showtimes'
import { ScreeningLink } from './ScreeningLink'

/** A film on one day with all of its showtimes across theaters. */
export function FilmRow({ film, onSelect, showTheater = true }: { film: FilmDay; onSelect: (s: ScreeningRow) => void; showTheater?: boolean }) {
  const phone = useIsPhone()
  const meta = [
    film.director ? `dir. ${film.director}` : null,
    film.runtime_min ? `${film.runtime_min} min` : null,
    film.showtimes[0].series ?? null,
  ].filter(Boolean).join(' · ')
  const showtimes = <Showtimes showtimes={film.showtimes} onSelect={onSelect} showTheater={showTheater} fold />

  if (phone) {
    return (
      <li className="py-4">
        <ScreeningLink s={film.showtimes[0]} onOpen={onSelect} className="flex gap-3 text-cream">
          <PosterThumb film={film} />
          <span className="min-w-0 self-center">
            <span className="block font-serif text-lg leading-snug">{film.title}</span>
            {(film.film_year || meta) && (
              <span className="mt-0.5 block font-mono text-xs leading-relaxed text-muted line-clamp-2">
                {[film.film_year, meta].filter(Boolean).join(' · ')}
              </span>
            )}
          </span>
        </ScreeningLink>
        <div className="mt-3">{showtimes}</div>
      </li>
    )
  }
  return (
    <li className="py-2">
      <div className="flex items-baseline gap-2 flex-wrap">
        <ScreeningLink s={film.showtimes[0]} onOpen={onSelect} className="font-serif text-base text-cream hover:text-marquee">{film.title}</ScreeningLink>
        {film.film_year && <span className="font-mono text-xs text-muted">{film.film_year}</span>}
        {meta && <span className="font-mono text-[10px] text-muted truncate">{meta}</span>}
      </div>
      <div className="mt-1.5">{showtimes}</div>
    </li>
  )
}
