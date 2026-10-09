import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { useState, useMemo, useEffect, useCallback } from 'react'
import { Page } from '@/components/layout/Page'
import { FilterPanel } from '@/components/filters/FilterPanel'
import { StatusLine } from '@/components/layout/StatusLine'
import { WeekPager } from '@/components/calendar/WeekPager'
import { WeekSection } from '@/components/calendar/WeekSection'
import { ScreeningDetailModal } from '@/components/calendar/ScreeningDetailModal'
import { useFilterState } from '@/hooks/useFilterState'
import type { ScreeningRow } from '@/lib/supabase-types'
import { startOfIsoWeek, isoDateString, todayStamp, addDays } from '@/lib/dates'

function parseWeek(s?: string): Date {
  const thisWeek = startOfIsoWeek(todayStamp())
  if (!s) return thisWeek
  const d = new Date(s + 'T00:00:00Z')
  return isNaN(d.getTime()) ? thisWeek : startOfIsoWeek(d)
}

/**
 * One week per page (the "week feed"). The week in view is the URL (`/week/:isoDate`, `/week` = this week), so
 * prev/next update the address bar and every week is linkable; the days of
 * that week stack vertically below with their screenings.
 */
export function ListingsPage() {
  const { isoDate } = useParams()
  const nav = useNavigate()
  const { search } = useLocation()
  const weekStart = useMemo(() => parseWeek(isoDate), [isoDate])
  const thisWeek = isoDateString(startOfIsoWeek(todayStamp()))
  const isCurrentWeek = isoDateString(weekStart) === thisWeek

  const f = useFilterState()
  const [open, setOpen] = useState<ScreeningRow | null>(null)

  const goToWeek = useCallback((target: Date) => {
    const iso = isoDateString(target)
    nav({ pathname: iso === thisWeek ? '/week' : `/week/${iso}`, search })  // filters live in the query string
    window.scrollTo({ top: 0 })
  }, [nav, thisWeek, search])
  const goPrev = useCallback(() => goToWeek(addDays(weekStart, -7)), [goToWeek, weekStart])
  const goNext = useCallback(() => goToWeek(addDays(weekStart, 7)), [goToWeek, weekStart])
  const goToday = useCallback(() => goToWeek(startOfIsoWeek(todayStamp())), [goToWeek])
  const goToDate = useCallback((day: Date) => goToWeek(startOfIsoWeek(day)), [goToWeek])

  // ← / → page through weeks unless the user is typing or the modal is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (open || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'ArrowLeft') goPrev()
      if (e.key === 'ArrowRight') goNext()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goPrev, goNext, open])

  const pagerProps = { weekStart, isCurrentWeek, onPrev: goPrev, onNext: goNext, onToday: goToday, onPickDate: goToDate }

  return (
    <Page>
      <div className="mb-4"><StatusLine /></div>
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
      />

      <div className="mt-6">
        <WeekPager {...pagerProps} />
      </div>
      <div className="font-mono text-[10px] text-muted mt-2">
        <Link to={{ pathname: '/', search }} className="underline hover:text-marquee">◂ month calendar</Link>
      </div>

      <div className="mt-3">
        <WeekSection
          key={isoDateString(weekStart)}
          weekStart={weekStart}
          theaters={f.theaters}
          formats={f.formats}
          era={f.era}
          view={f.view}
          hasFilters={f.hasFilters}
          onClearFilters={f.clear}
          onSelect={setOpen}
        />
      </div>

      <div className="mt-8 mb-6">
        <WeekPager {...pagerProps} compact />
      </div>

      <ScreeningDetailModal screening={open} onClose={() => setOpen(null)} />
    </Page>
  )
}
