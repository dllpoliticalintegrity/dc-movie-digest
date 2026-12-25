import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ScreeningRow } from '@/lib/supabase-types'
import { filmHref, groupFilms, shortDay } from '@/lib/filmPages'
import { FILM_GAUGES } from '@/lib/formats'
import { isPast } from '@/lib/dates'
import { sharedImages } from '@/lib/posters'
import { FormatBadge } from '@/components/calendar/FormatBadge'
import { PosterArt } from './PosterArt'

const SHOWN = 12

/**
 * The films of a theater or area as posters, soonest first, each going to the
 * film's page. On a phone they are a strip to swipe through, on wider screens
 * two rows and the rest on request.
 */
export function NowShowing({ screenings }: { screenings: ScreeningRow[] }) {
  const [all, setAll] = useState(false)
  const films = useMemo(() => groupFilms(screenings.filter(s => !isPast(s.start_at)))
    .map(({ slug, title, film_year, rows }) => ({
      key: slug ?? title, title, film_year, director: null, runtime_min: null,
      showtimes: [...rows].sort((a, b) => a.start_at.localeCompare(b.start_at)),
    }))
    .sort((a, b) => a.showtimes[0].start_at.localeCompare(b.showtimes[0].start_at) || a.title.localeCompare(b.title)), [screenings])
  const shared = useMemo(() => sharedImages(screenings), [screenings])
  const showtimes = films.reduce((n, f) => n + f.showtimes.length, 0)
  if (films.length === 0) return <p className="font-mono text-xs text-muted py-3">Nothing more today.</p>
  return (
    <>
      <p className="font-mono text-[11px] text-muted mt-2 max-sm:text-xs">
        {films.length} film{films.length === 1 ? '' : 's'} · {showtimes} showtime{showtimes === 1 ? '' : 's'}
      </p>
      <ul className="mt-3 grid grid-cols-6 gap-x-3 gap-y-4 max-sm:-mx-4 max-sm:flex max-sm:snap-x max-sm:scroll-pl-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:pb-2">
        {films.map((f, i) => {
          const gauge = f.showtimes.find(s => s.format && FILM_GAUGES.has(s.format))?.format ?? null
          const first = shortDay(f.showtimes[0].start_at)
          const last = shortDay(f.showtimes[f.showtimes.length - 1].start_at)
          return (
            <li key={f.key} className={`max-sm:w-28 max-sm:shrink-0 max-sm:snap-start ${!all && i >= SHOWN ? 'sm:hidden' : ''}`}>
              <Link to={filmHref(f.showtimes)} className="group block">
                <div className="relative border border-line group-hover:border-marquee">
                  <PosterArt film={f} shared={shared} className="group-hover:opacity-90" />
                  {gauge && <span className="absolute top-1.5 left-1.5 bg-screen/90 px-0.5"><FormatBadge format={gauge} /></span>}
                </div>
                <div className="mt-1.5 font-serif text-sm leading-tight text-cream line-clamp-2 group-hover:text-marquee">{f.title}</div>
                <div className="mt-0.5 font-mono text-[10px] text-muted max-sm:text-[11px]">{first === last ? first : `${first} to ${last.replace(/^\w+, /, '')}`}</div>
              </Link>
            </li>
          )
        })}
      </ul>
      {!all && films.length > SHOWN && (
        <button type="button" onClick={() => setAll(true)} className="mt-3 font-mono text-xs text-marquee underline hover:text-cream max-sm:hidden">{films.length - SHOWN} more films</button>
      )}
    </>
  )
}
