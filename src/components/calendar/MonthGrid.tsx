import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import type { ScreeningRow } from '@/lib/supabase-types'
import { formatTime, isoDateString, monthGrid, todayStamp, isPast } from '@/lib/dates'
import { groupByDay, groupByFilm, type FilmDay } from '@/lib/films'
import { theaterName, theaterCode } from '@/lib/theaters'
import { FILM_GAUGES } from '@/lib/formats'

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const DOW_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MAX_FILMS_PER_CELL = 8

export interface MonthGridProps {
  year: number
  month: number           // 0-based
  screenings: ScreeningRow[]
  loading: boolean
  onSelect: (s: ScreeningRow) => void
}

/**
 * The Alamo-style monthly calendar: a Monday-first grid, one cell per day,
 * each listing that day's films with their showtimes underneath. Long days
 * are capped and link through to the week feed for the rest.
 */
export function MonthGrid({ year, month, screenings, loading, onSelect }: MonthGridProps) {
  const rows = useMemo(() => monthGrid(year, month), [year, month])
  const byDay = useMemo(() => groupByDay(screenings), [screenings])
  const today = isoDateString(todayStamp())

  return (
    <div className="showtimes-calendar" data-testid={`month-${year}-${String(month + 1).padStart(2, '0')}`}>
      <div className="hidden md:grid grid-cols-7 border-b border-marquee font-mono text-[10px] uppercase tracking-widest text-muted">
        {DOW.map(d => <div key={d} className="px-2 py-1">{d}</div>)}
      </div>
      {rows.map((week, wi) => (
        <div key={wi} className="grid grid-cols-1 md:grid-cols-7 md:divide-x divide-line border-b border-line">
          {week.map(day => {
            const key = isoDateString(day)
            const inMonth = day.getUTCMonth() === month
            const isToday = key === today
            const films = inMonth ? groupByFilm(byDay[key] ?? []) : []
            const shown = films.slice(0, MAX_FILMS_PER_CELL)
            const hidden = films.length - shown.length
            const pastDay = key < today
            if (!inMonth) return <div key={key} className="hidden md:block min-h-[5rem] bg-card/40" aria-hidden />
            return (
              <section
                key={key}
                data-testid={`cell-${key}`}
                aria-label={`${DOW_LONG[(day.getUTCDay() + 6) % 7]}, ${MONTHS[month]} ${day.getUTCDate()}`}
                className={`min-h-[5rem] p-1.5 ${isToday ? 'bg-card ring-1 ring-inset ring-marquee' : ''} ${pastDay ? 'opacity-50' : ''}`}
              >
                <div className="flex items-baseline justify-between font-mono text-xs mb-1">
                  <Link to={`/week/${key}`} className={`${isToday ? 'text-marquee font-semibold' : 'text-muted'} hover:text-marquee`}>
                    <span className="md:hidden">{DOW[(day.getUTCDay() + 6) % 7]} · </span>{MONTHS[month].slice(0, 3)} {day.getUTCDate()}
                  </Link>
                  {!loading && films.length > 0 && <span className="text-[10px] text-muted/70">{films.length}</span>}
                </div>
                {loading ? (
                  <div className="font-mono text-[10px] text-muted">…</div>
                ) : films.length === 0 ? (
                  <div className="font-mono text-[10px] text-muted/50">—</div>
                ) : (
                  <ul className="space-y-1.5">
                    {shown.map(f => <CellFilm key={f.key} film={f} onSelect={onSelect} strikePast={isToday} />)}
                    {hidden > 0 && (
                      <li>
                        <Link to={`/week/${key}`} className="font-mono text-[10px] text-marquee underline decoration-dotted">+ {hidden} more</Link>
                      </li>
                    )}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function CellFilm({ film, onSelect, strikePast }: { film: FilmDay; onSelect: (s: ScreeningRow) => void; strikePast: boolean }) {
  const first = film.showtimes[0]
  const gauge = film.showtimes.some(s => s.format && FILM_GAUGES.has(s.format))
  return (
    <li className="calendar_showlink">
      <button onClick={() => onSelect(first)} className="text-left w-full leading-tight" title={film.film_year ? `${film.title} (${film.film_year})` : film.title}>
        <span className={`font-serif text-[12px] line-clamp-2 ${gauge ? 'text-marquee' : 'text-cream'}`}>{film.title}</span>
        {first.series && <span className="block font-mono text-[9px] text-muted truncate">{first.series}</span>}
      </button>
      <ul className="flex flex-wrap gap-x-1.5 gap-y-0.5 mt-0.5">
        {film.showtimes.map(s => (
          <li key={s.id}>
            <button
              onClick={() => onSelect(s)}
              title={`${formatTime(s.start_at)} · ${theaterName(s.theater, false)}${s.format ? ` · ${s.format}` : ''}`}
              className={`font-mono text-[10px] hover:text-marquee ${strikePast && isPast(s.start_at) ? 'text-muted/50 line-through' : 'text-muted'}`}
            >
              {formatTime(s.start_at)}<span className="text-muted/60">·{theaterCode(s.theater)}</span>
            </button>
          </li>
        ))}
      </ul>
    </li>
  )
}
