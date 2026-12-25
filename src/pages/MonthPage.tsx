import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { useState, useMemo, useCallback, useEffect } from 'react'
import { Page } from '@/components/layout/Page'
import { StatusLine } from '@/components/layout/StatusLine'
import { FilterPanel } from '@/components/filters/FilterPanel'
import { MonthGrid } from '@/components/calendar/MonthGrid'
import { PhoneMonth } from '@/components/calendar/PhoneMonth'
import { useIsPhone } from '@/hooks/useIsPhone'
import { ScreeningDetailModal } from '@/components/calendar/ScreeningDetailModal'
import { DayPopout } from '@/components/calendar/DayPopout'
import { FilmPopout } from '@/components/posters/FilmPopout'
import { sharedImages } from '@/lib/posters'
import { useFilterState } from '@/hooks/useFilterState'
import { useScreeningsForRange } from '@/hooks/useScreeningsForRange'
import type { ScreeningRow } from '@/lib/supabase-types'
import { dayStamp, monthGrid, todayStamp, isoDateString, startOfIsoWeek } from '@/lib/dates'
import { groupByDay, type FilmDay } from '@/lib/films'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function parseMonth(s?: string): { y: number; m: number } {
  const t = todayStamp()
  const now = { y: t.getUTCFullYear(), m: t.getUTCMonth() }
  if (!s) return now
  const m = /^(\d{4})-(\d{2})$/.exec(s)
  if (!m) return now
  const month = Number(m[2]) - 1
  return month >= 0 && month <= 11 ? { y: Number(m[1]), m: month } : now
}

/**
 * The month calendar: one month at a time as a grid of days, every day listing
 * its films and showtimes, in the manner of Alamo Drafthouse's monthly
 * calendar. The month lives in the URL (`/month/2026-11`; `/calendar` is this month).
 */
export function MonthPage() {
  const { yyyymm } = useParams()
  const nav = useNavigate()
  const { search } = useLocation()
  const { y, m } = useMemo(() => parseMonth(yyyymm), [yyyymm])
  const t = todayStamp()
  const isThisMonth = y === t.getUTCFullYear() && m === t.getUTCMonth()
  const rows = useMemo(() => monthGrid(y, m), [y, m])
  const first = rows[0][0]
  const last = rows[rows.length - 1][6]

  const phone = useIsPhone()
  const f = useFilterState()
  const { screenings, loading, error } = useScreeningsForRange(first, last, f.theaters ?? undefined, f.formats, f.era, f.multiplex, f.kids)
  const [open, setOpen] = useState<ScreeningRow | null>(null)
  const [expanded, setExpanded] = useState<Date | null>(null)
  const [filmOpen, setFilmOpen] = useState<FilmDay | null>(null)
  const closeFilm = useCallback(() => setFilmOpen(null), [])
  const shared = useMemo(() => sharedImages(screenings), [screenings])
  const expandedScreenings = useMemo(
    () => (expanded ? groupByDay(screenings)[isoDateString(expanded)] ?? [] : []),
    [expanded, screenings],
  )
  const closeExpanded = useCallback(() => setExpanded(null), [])

  const goTo = useCallback((year: number, month: number) => {
    const d = dayStamp(year, month, 1)
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
    const now = todayStamp()
    const isNow = d.getUTCFullYear() === now.getUTCFullYear() && d.getUTCMonth() === now.getUTCMonth()
    nav({ pathname: isNow ? '/calendar' : `/month/${key}`, search })
    window.scrollTo({ top: 0 })
  }, [nav, search])
  const goPrev = useCallback(() => goTo(y, m - 1), [goTo, y, m])
  const goNext = useCallback(() => goTo(y, m + 1), [goTo, y, m])
  const goToday = useCallback(() => goTo(t.getUTCFullYear(), t.getUTCMonth()), [goTo, t])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (open || expanded || filmOpen || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'ArrowLeft') goPrev()
      if (e.key === 'ArrowRight') goNext()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goPrev, goNext, open, expanded, filmOpen])

  const thisWeek = `/week/${isoDateString(startOfIsoWeek(todayStamp()))}`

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

      <nav aria-label="month navigation" className="relative flex items-center gap-3 flex-wrap font-mono text-xs mt-6 mb-3 max-sm:mt-3 max-sm:flex-nowrap max-sm:gap-2">
        <button onClick={goPrev} aria-label="previous month" className="border border-line bg-card px-2 py-1 hover:border-marquee hover:text-marquee text-muted max-sm:flex max-sm:h-11 max-sm:w-11 max-sm:shrink-0 max-sm:items-center max-sm:justify-center max-sm:text-2xl max-sm:leading-none max-sm:text-marquee">◂<span className="max-sm:hidden"> prev</span></button>
        <div className="flex-1 flex items-baseline justify-center gap-3 min-w-0">
          <h2 className="font-serif text-xl font-bold text-cream whitespace-nowrap max-sm:font-display max-sm:font-normal max-sm:tracking-wide">{MONTHS[m]} {y}</h2>
          {isThisMonth && <span className="font-mono text-[10px] tracking-widest border border-marquee text-marquee px-1.5 py-0.5 whitespace-nowrap max-sm:hidden">THIS MONTH</span>}
          <span className="text-muted tracking-widest hidden sm:inline">{loading ? '…' : `${screenings.length} SHOWTIME${screenings.length === 1 ? '' : 'S'}`}</span>
        </div>
        {!isThisMonth && <button onClick={goToday} className="underline text-muted hover:text-marquee max-sm:h-11 max-sm:px-1 max-sm:text-sm">Today</button>}
        <Link to={{ pathname: thisWeek, search }} className="underline text-muted hover:text-marquee max-sm:hidden">week feed</Link>
        <button onClick={goNext} aria-label="next month" className="border border-line bg-card px-2 py-1 hover:border-marquee hover:text-marquee text-muted max-sm:flex max-sm:h-11 max-sm:w-11 max-sm:shrink-0 max-sm:items-center max-sm:justify-center max-sm:text-2xl max-sm:leading-none max-sm:text-marquee"><span className="max-sm:hidden">next </span>▸</button>
      </nav>

      {error && <div className="font-mono text-xs text-reel py-4">Could not load this month: {error}</div>}
      {!error && phone && <PhoneMonth key={`${y}-${m}`} year={y} month={m} screenings={screenings} loading={loading} onSelect={setOpen} />}
      {!error && !phone && <MonthGrid year={y} month={m} screenings={screenings} loading={loading} onSelect={setOpen} onExpand={setExpanded} onExpandFilm={setFilmOpen} />}

      {!error && !loading && screenings.length === 0 && f.hasFilters && (
        <div className="font-mono text-xs text-muted py-3">
          No screenings match your filters this month.{' '}
          <button onClick={f.clear} className="underline hover:text-marquee">Clear filters</button>
        </div>
      )}

      {expanded && (
        <DayPopout
          day={expanded}
          screenings={expandedScreenings}
          onClose={closeExpanded}
          onSelect={setOpen}
          suspended={open !== null}
        />
      )}
      {filmOpen && (
        <FilmPopout
          film={filmOpen}
          shared={shared}
          period="this day"
          onClose={closeFilm}
          onSelect={setOpen}
          suspended={open !== null}
        />
      )}
      <ScreeningDetailModal screening={open} onClose={() => setOpen(null)} />
    </Page>
  )
}
