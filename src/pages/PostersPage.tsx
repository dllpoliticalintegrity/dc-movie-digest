import { useMemo, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { StatusLine } from '@/components/layout/StatusLine'
import { FilterPanel } from '@/components/filters/FilterPanel'
import { WeekPager } from '@/components/calendar/WeekPager'
import { ScreeningDetailModal } from '@/components/calendar/ScreeningDetailModal'
import { FormatBadge } from '@/components/calendar/FormatBadge'
import { PosterArt } from '@/components/posters/PosterArt'
import { sharedImages } from '@/lib/posters'
import { FilmPopout } from '@/components/posters/FilmPopout'
import { ScreeningLink } from '@/components/calendar/ScreeningLink'
import { useFilterState } from '@/hooks/useFilterState'
import { useWeekNavigation } from '@/hooks/useWeekNavigation'
import { useScreeningsForWeek } from '@/hooks/useScreenings'
import type { ScreeningRow } from '@/lib/supabase-types'
import { groupByFilm, type FilmDay } from '@/lib/films'
import { SORTS, sortFilms, isOver, type Sort } from '@/lib/posterSort'
import { FILM_GAUGES } from '@/lib/formats'
import { isoDateString } from '@/lib/dates'

const GRID = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-6 mt-4 max-sm:gap-x-3 max-sm:gap-y-5 max-sm:mt-3'

/**
 * The home page: a poster for every film showing in the week (`/` = this
 * week, `/posters/:isoDate` = another); a poster opens that film's showtimes
 * for the week. Films whose showtimes have all passed sink to the end, greyed.
 */
export function PostersPage() {
  const f = useFilterState()
  const [film, setFilm] = useState<FilmDay | null>(null)
  const [open, setOpen] = useState<ScreeningRow | null>(null)
  const [sort, setSort] = useState<Sort>('featured')
  const { weekStart, search, pagerProps } = useWeekNavigation('/posters', film !== null || open !== null, '/')
  const { screenings, loading, error } = useScreeningsForWeek(weekStart, f.theaters ?? undefined, f.formats, f.era, f.multiplex, f.kids)
  const films = useMemo(() => sortFilms(groupByFilm(screenings), sort), [screenings, sort])
  const shared = useMemo(() => sharedImages(screenings), [screenings])
  const closeFilm = useCallback(() => setFilm(null), [])

  return (
    <Page wide headline>
      <div className="mb-4 max-sm:mb-3"><StatusLine /></div>
      <FilterPanel
        theaters={f.theaters}
        formats={f.formats}
        era={f.era}
        view={f.view}
        onToggleTheater={f.toggleTheater}
        onSetTheaters={f.setTheaters}
        onToggleFormat={f.toggleFormat}
        onSetEra={f.setEra}
        onSetView={f.setView}
        onClear={f.clear}
        multiplex={f.multiplex}
        onSetMultiplex={f.setMultiplex}
        kids={f.kids}
        onSetKids={f.kidsAvailable ? f.setKids : undefined}
        viewSwitch={false}
      />

      <div className="mt-6 max-sm:mt-3"><WeekPager {...pagerProps} /></div>
      <div className="flex items-center gap-4 flex-wrap font-mono text-[10px] text-muted mt-3 max-sm:mt-2 max-sm:text-xs">
        <span className="tracking-widest max-sm:tracking-normal">{loading ? '…' : `${films.length} FILM${films.length === 1 ? '' : 'S'} THIS WEEK`}</span>
        <label className="sm:hidden ml-auto flex items-center gap-2 text-xs">
          Sort
          <select
            value={sort}
            onChange={e => setSort(e.target.value as Sort)}
            className="h-11 border border-line bg-card px-2 font-mono text-base text-cream"
          >
            {SORTS.map(s => <option key={s.key} value={s.key}>{s.label.charAt(0).toUpperCase() + s.label.slice(1)}</option>)}
          </select>
        </label>
        <span className="flex gap-1 ml-auto max-sm:hidden" role="group" aria-label="sort">
          {SORTS.map(s => (
            <button
              key={s.key}
              onClick={() => setSort(s.key)}
              aria-pressed={sort === s.key}
              className={`px-2 py-0.5 border ${sort === s.key ? 'border-marquee text-marquee' : 'border-line text-muted hover:text-cream'}`}
            >
              {s.label}
            </button>
          ))}
        </span>
        <Link to={{ pathname: `/week/${isoDateString(weekStart)}`, search }} className="underline hover:text-marquee max-sm:hidden">week feed</Link>
      </div>

      {error && <div className="font-mono text-xs text-reel py-4">Could not load this week: {error}</div>}
      {loading && (
        <div role="status">
          <span className="sr-only">Loading films…</span>
          {/* blank frames where the posters will hang, so nothing moves when they arrive */}
          <div aria-hidden className={GRID}>
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i}>
                <div className="aspect-[2/3] border border-line bg-card motion-safe:animate-pulse" />
                <div className="mt-2 h-10" />
              </div>
            ))}
          </div>
        </div>
      )}
      {!loading && !error && films.length === 0 && (
        <div className="font-mono text-xs text-muted py-6">
          Nothing listed this week{f.hasFilters ? ' with these filters' : ''}.
          {f.hasFilters && <> <button onClick={f.clear} className="underline hover:text-marquee">Clear filters</button></>}
        </div>
      )}

      {!loading && !error && films.length > 0 && (
        <ul className={GRID} data-testid="poster-grid">
          {films.map(film => <PosterCard key={film.key} film={film} shared={shared} onOpen={() => setFilm(film)} />)}
        </ul>
      )}

      {film && <FilmPopout film={film} shared={shared} onClose={closeFilm} onSelect={setOpen} suspended={open !== null} />}
      <ScreeningDetailModal screening={open} onClose={() => setOpen(null)} />
    </Page>
  )
}

function PosterCard({ film, shared, onOpen }: { film: FilmDay; shared: ReadonlySet<string>; onOpen: () => void }) {
  const theaters = new Set(film.showtimes.map(s => s.theater)).size
  const gauge = film.showtimes.find(s => s.format && FILM_GAUGES.has(s.format))?.format ?? null
  // every showtime this week has passed: the poster stays, greyed, after the films still to come
  const over = isOver(film)
  const count = `${film.showtimes.length} showtime${film.showtimes.length === 1 ? '' : 's'}`
  return (
    <li data-over={over || undefined}>
      <ScreeningLink
        s={film.showtimes[0]}
        onOpen={onOpen}
        label={`${film.title}${film.film_year ? ` (${film.film_year})` : ''}: ${count} this week${over ? ', all passed' : ''}`}
        className="group block w-full text-left"
      >
        <div className={`relative overflow-hidden border border-line group-hover:border-marquee transition-colors ${over ? 'grayscale opacity-40 group-hover:opacity-60' : ''}`}>
          <PosterArt film={film} shared={shared} className="group-hover:opacity-90" />
          {gauge && <span className="absolute top-1.5 left-1.5 bg-screen/90 px-0.5"><FormatBadge format={gauge} /></span>}
        </div>
        <div className={`mt-1.5 font-serif text-sm leading-tight line-clamp-2 max-sm:mt-2 max-sm:text-base max-sm:leading-snug group-hover:text-marquee ${over ? 'text-muted' : 'text-cream'}`}>{film.title}</div>
        <div className="font-mono text-[10px] text-muted max-sm:text-[11px]">
          {film.film_year ? `${film.film_year} · ` : ''}{over ? 'no more showtimes this week' : `${count} · ${theaters} theater${theaters === 1 ? '' : 's'}`}
        </div>
      </ScreeningLink>
    </li>
  )
}
