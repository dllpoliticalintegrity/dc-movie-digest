import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Maximize2 } from 'lucide-react'
import type { ScreeningRow } from '@/lib/supabase-types'
import { formatTime, isoDateString, monthGrid, todayStamp } from '@/lib/dates'
import { groupByDay, groupByFilm, topFilms, type FilmDay } from '@/lib/films'
import { theaterCode } from '@/lib/theaters'
import { FILM_GAUGES } from '@/lib/formats'
import { ScreeningLink } from './ScreeningLink'

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const DOW_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const FILMS_PER_CELL = 5

export interface MonthGridProps {
  year: number
  month: number           // 0-based
  screenings: ScreeningRow[]
  loading: boolean
  onSelect: (s: ScreeningRow) => void
  /** open the popout listing every film of this day */
  onExpand: (day: Date) => void
  /** open one film's showtimes for its day (a click on the film); without it a click opens the first showtime */
  onExpandFilm?: (film: FilmDay) => void
}

/**
 * The Alamo-style monthly calendar: a Monday-first grid, one cell per day,
 * each naming that day's films. A cell shows the day's top five films (film
 * prints, then older films, then series screenings) in time order with the
 * theater under each; a film opens a popout with its showtimes for the day,
 * and the expand button opens the whole day.
 */
export function MonthGrid({ year, month, screenings, loading, onSelect, onExpand, onExpandFilm }: MonthGridProps) {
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
            const shown = topFilms(films, FILMS_PER_CELL)
            const hidden = films.length - shown.length
            const label = `${DOW_LONG[(day.getUTCDay() + 6) % 7]}, ${MONTHS[month]} ${day.getUTCDate()}`
            const pastDay = key < today
            if (!inMonth) return <div key={key} className="hidden md:block min-h-[5rem] bg-card/40" aria-hidden />
            return (
              <section
                key={key}
                data-testid={`cell-${key}`}
                aria-label={label}
                className={`min-h-[5rem] p-1.5 ${isToday ? 'bg-card ring-1 ring-inset ring-marquee' : ''} ${pastDay ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center justify-between gap-1 font-mono text-xs mb-1">
                  <Link to={`/week/${key}`} className={`${isToday ? 'text-marquee font-semibold' : 'text-muted'} hover:text-marquee`}>
                    <span className="md:hidden">{DOW[(day.getUTCDay() + 6) % 7]} · </span>{MONTHS[month].slice(0, 3)} {day.getUTCDate()}
                  </Link>
                  {!loading && films.length > 0 && (
                    <button
                      onClick={() => onExpand(day)}
                      aria-label={`expand ${label}`}
                      title={`All ${films.length} film${films.length === 1 ? '' : 's'} on ${label}`}
                      className="flex items-center gap-1 text-[10px] text-muted/70 hover:text-marquee"
                    >
                      {films.length}
                      <Maximize2 size={11} aria-hidden />
                    </button>
                  )}
                </div>
                {loading ? (
                  <div className="font-mono text-[10px] text-muted">…</div>
                ) : films.length === 0 ? (
                  <div className="font-mono text-[10px] text-muted/50">—</div>
                ) : (
                  <ul className="space-y-1.5">
                    {shown.map(f => <CellFilm key={f.key} film={f} onSelect={onSelect} onExpand={onExpandFilm} />)}
                    {hidden > 0 && (
                      <li>
                        <button onClick={() => onExpand(day)} className="font-mono text-[10px] text-marquee underline decoration-dotted">
                          + {hidden} more
                        </button>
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

function CellFilm({ film, onSelect, onExpand }: {
  film: FilmDay
  onSelect: (s: ScreeningRow) => void
  onExpand?: (film: FilmDay) => void
}) {
  const first = film.showtimes[0]
  const gauge = film.showtimes.some(s => s.format && FILM_GAUGES.has(s.format))
  const codes = Array.from(new Set(film.showtimes.map(s => theaterCode(s.theater))))
  const n = film.showtimes.length
  const where = `${codes.join(', ')}${n > 1 ? ` · ${n} showtimes` : ''}`
  return (
    <li className="calendar_showlink">
      <ScreeningLink
        s={first}
        onOpen={onExpand ? () => onExpand(film) : onSelect}
        className="block text-left w-full leading-tight hover:text-marquee"
        title={`${film.film_year ? `${film.title} (${film.film_year})` : film.title} · ${film.showtimes.map(s => formatTime(s.start_at)).join(', ')}`}
      >
        <span className={`font-serif text-[12px] line-clamp-2 ${gauge ? 'text-marquee' : 'text-cream'}`}>{film.title}</span>
        {first.series && <span className="block font-mono text-[9px] text-muted truncate">{first.series}</span>}
        <span className="block font-mono text-[9px] text-muted/70 truncate">{where}</span>
      </ScreeningLink>
    </li>
  )
}
