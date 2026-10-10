import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Maximize2 } from 'lucide-react'
import type { ScreeningRow } from '@/lib/supabase-types'
import { formatTime, isoDateString, monthGrid, todayStamp, isPast } from '@/lib/dates'
import { groupByDay, groupByFilm, topFilms, type FilmDay } from '@/lib/films'
import { theaterName, theaterCode } from '@/lib/theaters'
import { FILM_GAUGES } from '@/lib/formats'
import { ScreeningLink } from './ScreeningLink'

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const DOW_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const FILMS_PER_CELL = 5
/** showtimes listed under a film in a cell before the rest move behind "expand" */
export const SHOWTIMES_PER_FILM = 3

export interface MonthGridProps {
  year: number
  month: number           // 0-based
  screenings: ScreeningRow[]
  loading: boolean
  onSelect: (s: ScreeningRow) => void
  /** open the popout listing every film of this day */
  onExpand: (day: Date) => void
  /** open one film's showtimes for its day (offered when it has more than SHOWTIMES_PER_FILM) */
  onExpandFilm?: (film: FilmDay) => void
}

/**
 * The Alamo-style monthly calendar: a Monday-first grid, one cell per day,
 * each listing that day's films with their showtimes underneath. A cell shows
 * the day's top five films (film prints, then older films, then series
 * screenings) in time order; the expand button opens the whole day.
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
                    {shown.map(f => <CellFilm key={f.key} film={f} onSelect={onSelect} onExpand={onExpandFilm} strikePast={isToday} />)}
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

function CellFilm({ film, onSelect, onExpand, strikePast }: {
  film: FilmDay
  onSelect: (s: ScreeningRow) => void
  onExpand?: (film: FilmDay) => void
  strikePast: boolean
}) {
  const first = film.showtimes[0]
  const overflow = onExpand && film.showtimes.length > SHOWTIMES_PER_FILM
  const listed = overflow ? film.showtimes.slice(0, SHOWTIMES_PER_FILM) : film.showtimes
  const gauge = film.showtimes.some(s => s.format && FILM_GAUGES.has(s.format))
  return (
    <li className="calendar_showlink">
      <ScreeningLink s={first} onOpen={onSelect} className="block text-left w-full leading-tight" title={film.film_year ? `${film.title} (${film.film_year})` : film.title}>
        <span className={`font-serif text-[12px] line-clamp-2 ${gauge ? 'text-marquee' : 'text-cream'}`}>{film.title}</span>
        {first.series && <span className="block font-mono text-[9px] text-muted truncate">{first.series}</span>}
      </ScreeningLink>
      <ul className="flex flex-wrap gap-x-1.5 gap-y-0.5 mt-0.5">
        {listed.map(s => (
          <li key={s.id}>
            <ScreeningLink
              s={s}
              onOpen={onSelect}
              title={`${formatTime(s.start_at)} · ${theaterName(s.theater, false)}${s.format ? ` · ${s.format}` : ''}`}
              className={`font-mono text-[10px] hover:text-marquee ${strikePast && isPast(s.start_at) ? 'text-muted/50 line-through' : 'text-muted'}`}
            >
              {formatTime(s.start_at)}<span className="text-muted/60">·{theaterCode(s.theater)}</span>
            </ScreeningLink>
          </li>
        ))}
        {overflow && (
          <li>
            <button
              onClick={() => onExpand(film)}
              aria-label={`All ${film.showtimes.length} showtimes of ${film.title}`}
              className="font-mono text-[10px] text-marquee underline decoration-dotted hover:text-cream"
            >
              expand (+{film.showtimes.length - SHOWTIMES_PER_FILM})
            </button>
          </li>
        )}
      </ul>
    </li>
  )
}
