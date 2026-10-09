import { useEffect, useMemo, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { X } from 'lucide-react'
import type { ScreeningRow } from '@/lib/supabase-types'
import { groupByFilm } from '@/lib/films'
import { formatDayLong, isoDateString, startOfIsoWeek } from '@/lib/dates'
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
  const closeRef = useRef<HTMLButtonElement>(null)
  const films = useMemo(() => groupByFilm(screenings), [screenings])
  const week = isoDateString(startOfIsoWeek(day))

  // Move focus into the dialog, and hand it back to the expand button on close.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    return () => previous?.focus?.()
  }, [])

  useEffect(() => {
    if (suspended) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, suspended])

  return (
    <div
      data-testid="day-popout-backdrop"
      onClick={onClose}
      className="fixed inset-0 z-40 bg-black/70 flex items-start justify-center p-4 sm:p-8 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="day-popout-title"
        onClick={e => e.stopPropagation()}
        className="bg-card border-2 border-marquee shadow-[0_12px_40px_rgba(0,0,0,0.7)] max-w-xl w-full p-5 mt-8 relative"
      >
        <button
          ref={closeRef}
          onClick={onClose}
          aria-label="close"
          className="absolute top-3 right-3 text-muted hover:text-marquee"
        >
          <X size={20} aria-hidden />
        </button>
        <h2 id="day-popout-title" className="font-serif text-xl font-bold text-cream pr-8">{formatDayLong(day)}</h2>
        <div className="font-mono text-[10px] text-muted tracking-widest mt-1">
          {films.length} FILM{films.length === 1 ? '' : 'S'} · {screenings.length} SHOWTIME{screenings.length === 1 ? '' : 'S'}
        </div>
        <ul className="divide-y divide-dashed divide-line mt-3">
          {films.map(f => <FilmRow key={f.key} film={f} onSelect={onSelect} />)}
        </ul>
        <div className="mt-4 pt-3 border-t border-line font-mono text-xs">
          <Link to={{ pathname: `/week/${week}`, search }} className="underline text-muted hover:text-marquee">
            see this week in the week feed →
          </Link>
        </div>
      </div>
    </div>
  )
}
