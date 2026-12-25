import { useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { ScreeningRow } from '@/lib/supabase-types'
import { groupByFilm } from '@/lib/films'
import { formatDayLong, isoDateString, startOfIsoWeek } from '@/lib/dates'
import { Dialog } from '@/components/layout/Dialog'
import { FilmRow } from './FilmRow'

export interface DayPopoutProps {
  /** UTC day stamp of the day shown */
  day: Date
  screenings: ScreeningRow[]
  onClose: () => void
  onSelect: (s: ScreeningRow) => void
  /** true while a screening detail is open on top, so Escape closes that first */
  suspended?: boolean
}

/** Every film and showtime of one calendar day, opened from the day's expand button. */
export function DayPopout({ day, screenings, onClose, onSelect, suspended = false }: DayPopoutProps) {
  const { search } = useLocation()
  const films = useMemo(() => groupByFilm(screenings), [screenings])
  const week = isoDateString(startOfIsoWeek(day))

  return (
    <Dialog labelledBy="day-popout-title" onClose={onClose} suspended={suspended} testId="day-popout-backdrop">
      <h2 id="day-popout-title" className="font-serif text-xl font-bold text-cream pr-8">{formatDayLong(day)}</h2>
      <div className="font-mono text-[10px] text-muted tracking-widest mt-1">
        {films.length} FILM{films.length === 1 ? '' : 'S'} · {screenings.length} SHOWTIME{screenings.length === 1 ? '' : 'S'}
      </div>
      <ul className="divide-y divide-dashed divide-line mt-3">
        {films.map(f => <FilmRow key={f.key} film={f} onSelect={onSelect} />)}
      </ul>
      <div className="mt-4 pt-3 border-t border-line font-mono text-xs">
        <Link to={{ pathname: `/week/${week}`, search }} className="underline text-muted hover:text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
          see this week in the week feed →
        </Link>
      </div>
    </Dialog>
  )
}
