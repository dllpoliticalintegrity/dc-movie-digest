import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ScreeningRow } from '@/lib/supabase-types'
import type { FilmDay } from '@/lib/films'
import { groupByDay } from '@/lib/films'
import { formatDayLong, isPast } from '@/lib/dates'
import { filmPath } from '@/lib/filmPages'
import { useIsPhone } from '@/hooks/useIsPhone'
import { Dialog } from '@/components/layout/Dialog'
import { Showtimes } from '@/components/calendar/Showtimes'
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
  const phone = useIsPhone()
  const [withEarlier, setWithEarlier] = useState(false)
  // On a phone the showtimes still to come lead; the ones already gone wait behind a button (unless they are all there is).
  const ahead = useMemo(() => film.showtimes.filter(s => !isPast(s.start_at)), [film])
  const earlier = phone && !withEarlier && ahead.length > 0 ? film.showtimes.length - ahead.length : 0
  const byDay = useMemo(() => groupByDay(earlier > 0 ? ahead : film.showtimes), [film, ahead, earlier])
  const days = Object.keys(byDay).sort()
  const theaters = new Set(film.showtimes.map(s => s.theater)).size
  const description = film.showtimes.find(s => s.description)?.description
  const series = film.showtimes.find(s => s.series)?.series
  const page = filmPath(film.showtimes)
  const facts = [
    film.director ? `dir. ${film.director}` : null,
    film.runtime_min ? `${film.runtime_min} min` : null,
  ].filter(Boolean).join(' · ')

  return (
    <Dialog labelledBy="film-popout-title" onClose={onClose} suspended={suspended} testId="film-popout-backdrop" wide>
      <div className="flex gap-4">
        <div className="w-24 sm:w-32 shrink-0"><PosterArt film={film} shared={shared} /></div>
        <div className="min-w-0 pr-6 max-sm:pr-10">
          {series && <div className="font-mono text-[10px] uppercase tracking-widest text-marquee max-sm:text-xs max-sm:normal-case max-sm:tracking-normal">{series}</div>}
          <h2 id="film-popout-title" className="font-serif text-xl font-bold text-cream">
            {page ? <Link to={page} className="hover:text-marquee">{film.title}</Link> : film.title}
            {film.film_year ? <span className="text-muted font-normal"> ({film.film_year})</span> : null}
          </h2>
          {facts && <div className="font-mono text-xs text-muted mt-1">{facts}</div>}
          <div className="font-mono text-[10px] text-muted tracking-widest mt-1 max-sm:text-[11px] max-sm:tracking-normal">
            {film.showtimes.length} SHOWTIME{film.showtimes.length === 1 ? '' : 'S'} · {theaters} THEATER{theaters === 1 ? '' : 'S'} {period.toUpperCase()}
          </div>
          {description && <p className="font-serif text-sm text-cream/85 mt-2 line-clamp-4 max-sm:hidden">{description}</p>}
        </div>
      </div>
      {description && <p className="sm:hidden font-serif text-base text-cream/85 mt-3 line-clamp-3">{description}</p>}
      {earlier > 0 && (
        <button type="button" onClick={() => setWithEarlier(true)} className="mt-3 block min-h-11 font-mono text-sm text-muted underline">
          Show {earlier} earlier showtime{earlier === 1 ? '' : 's'}
        </button>
      )}
      <ol className="mt-4 max-sm:mt-2 divide-y divide-line border-t border-line">
        {days.map(key => (
          <li key={key} className="py-2 max-sm:py-4">
            <h3 className="font-mono text-xs tracking-widest text-muted mb-1 max-sm:mb-3 max-sm:text-sm max-sm:tracking-normal max-sm:text-marquee">{formatDayLong(new Date(key + 'T00:00:00Z')).toUpperCase()}</h3>
            <Showtimes showtimes={byDay[key]} onSelect={onSelect} />
          </li>
        ))}
      </ol>
      {page && (
        <div className="mt-4 pt-3 border-t border-line font-mono text-xs max-sm:text-sm">
          <Link to={page} className="underline text-muted hover:text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">every date and theater for this film →</Link>
        </div>
      )}
    </Dialog>
  )
}
