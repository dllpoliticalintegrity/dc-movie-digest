import { useMemo } from 'react'
import type { ScreeningRow } from '@/lib/supabase-types'
import type { FilmDay } from '@/lib/films'
import { groupByDay } from '@/lib/films'
import { formatDayLong } from '@/lib/dates'
import { Dialog } from '@/components/layout/Dialog'
import { ShowtimeChip } from '@/components/calendar/ShowtimeChip'
import { PosterArt } from './PosterArt'

export interface FilmPopoutProps {
  film: FilmDay
  onClose: () => void
  onSelect: (s: ScreeningRow) => void
  suspended?: boolean
  /** images to skip as posters (see sharedImages) */
  shared?: ReadonlySet<string>
  /** what the showtimes cover, for the counts line ("this week", "this day") */
  period?: string
}

/** One film's showtimes for the week, day by day, opened from its poster. */
export function FilmPopout({ film, shared, period = 'this week', onClose, onSelect, suspended = false }: FilmPopoutProps) {
  const byDay = useMemo(() => groupByDay(film.showtimes), [film])
  const days = Object.keys(byDay).sort()
  const theaters = new Set(film.showtimes.map(s => s.theater)).size
  const description = film.showtimes.find(s => s.description)?.description
  const series = film.showtimes.find(s => s.series)?.series
  const facts = [
    film.director ? `dir. ${film.director}` : null,
    film.runtime_min ? `${film.runtime_min} min` : null,
  ].filter(Boolean).join(' · ')

  return (
    <Dialog labelledBy="film-popout-title" onClose={onClose} suspended={suspended} testId="film-popout-backdrop" wide>
      <div className="flex gap-4">
        <div className="w-24 sm:w-32 shrink-0"><PosterArt film={film} shared={shared} /></div>
        <div className="min-w-0 pr-6">
          {series && <div className="font-mono text-[10px] uppercase tracking-widest text-marquee">{series}</div>}
          <h2 id="film-popout-title" className="font-serif text-xl font-bold text-cream">
            {film.title}{film.film_year ? <span className="text-muted font-normal"> ({film.film_year})</span> : null}
          </h2>
          {facts && <div className="font-mono text-xs text-muted mt-1">{facts}</div>}
          <div className="font-mono text-[10px] text-muted tracking-widest mt-1">
            {film.showtimes.length} SHOWTIME{film.showtimes.length === 1 ? '' : 'S'} · {theaters} THEATER{theaters === 1 ? '' : 'S'} {period.toUpperCase()}
          </div>
          {description && <p className="font-serif text-sm text-cream/85 mt-2 line-clamp-4">{description}</p>}
        </div>
      </div>
      <ol className="mt-4 divide-y divide-line border-t border-line">
        {days.map(key => (
          <li key={key} className="py-2">
            <h3 className="font-mono text-xs tracking-widest text-muted mb-1">{formatDayLong(new Date(key + 'T00:00:00Z')).toUpperCase()}</h3>
            <div className="flex flex-wrap gap-1.5">
              {byDay[key].map(s => <ShowtimeChip key={s.id} s={s} onClick={() => onSelect(s)} />)}
            </div>
          </li>
        ))}
      </ol>
    </Dialog>
  )
}
