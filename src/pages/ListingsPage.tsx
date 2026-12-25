import { Link } from 'react-router-dom'
import { useState } from 'react'
import { Page } from '@/components/layout/Page'
import { FilterPanel } from '@/components/filters/FilterPanel'
import { StatusLine } from '@/components/layout/StatusLine'
import { WeekPager } from '@/components/calendar/WeekPager'
import { WeekSection } from '@/components/calendar/WeekSection'
import { ScreeningDetailModal } from '@/components/calendar/ScreeningDetailModal'
import { useFilterState } from '@/hooks/useFilterState'
import { useWeekNavigation } from '@/hooks/useWeekNavigation'
import type { ScreeningRow } from '@/lib/supabase-types'
import { isoDateString } from '@/lib/dates'

/**
 * One week per page (the "week feed"). The week in view is the URL (`/week/:isoDate`, `/week` = this week), so
 * prev/next update the address bar and every week is linkable; the days of
 * that week stack vertically below with their screenings.
 */
export function ListingsPage() {
  const f = useFilterState()
  const [open, setOpen] = useState<ScreeningRow | null>(null)
  const { weekStart, search, pagerProps } = useWeekNavigation('/week', open !== null)

  return (
    <Page headline>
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
      />

      <div className="mt-6 max-sm:mt-3">
        <WeekPager {...pagerProps} />
      </div>
      <div className="font-mono text-[10px] text-muted mt-2 flex gap-4 max-sm:hidden">
        <Link to={{ pathname: '/calendar', search }} className="underline hover:text-marquee">◂ month calendar</Link>
        <Link to={{ pathname: `/posters/${isoDateString(weekStart)}`, search }} className="underline hover:text-marquee">posters for this week</Link>
      </div>

      <div className="mt-3">
        <WeekSection
          key={isoDateString(weekStart)}
          weekStart={weekStart}
          theaters={f.theaters}
          formats={f.formats}
          era={f.era}
          multiplex={f.multiplex}
          kids={f.kids}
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
