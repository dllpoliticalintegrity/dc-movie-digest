import { useMemo } from 'react'
import type { ScreeningRow } from '@/lib/supabase-types'
import { useScreeningsForWeek } from '@/hooks/useScreenings'
import type { View } from '@/hooks/useFilterState'
import type { Era } from '@/lib/era'
import type { MultiplexMode } from '@/lib/theaters'
import { dayId, sevenDays, formatWeekRange, formatDayHeading, formatDayLong, isoDateString, todayStamp } from '@/lib/dates'
import { groupByDay } from '@/lib/films'
import { useIsPhone } from '@/hooks/useIsPhone'
import { DayList } from './DayList'
import { DayRail } from './DayRail'

export interface WeekSectionProps {
  weekStart: Date
  theaters: string[] | null
  formats: string[]
  era: Era
  multiplex?: MultiplexMode
  kids?: boolean
  view: View
  hasFilters: boolean
  onClearFilters: () => void
  onSelect: (s: ScreeningRow) => void
}

/**
 * One "page" of the listings: a sticky week header followed by the days of
 * that week, each with its screenings grouped by film (or as a flat list).
 * In the current week the days already gone are left out, so the feed starts
 * with today; past and future weeks show all seven days.
 */
export function WeekSection({ weekStart, theaters, formats, era, multiplex, kids, view, hasFilters, onClearFilters, onSelect }: WeekSectionProps) {
  const phone = useIsPhone()
  const { screenings, loading, error } = useScreeningsForWeek(weekStart, theaters ?? undefined, formats, era, multiplex, kids)
  const days = useMemo(() => sevenDays(weekStart), [weekStart])
  const today = isoDateString(todayStamp())
  const isCurrentWeek = days.some(d => isoDateString(d) === today)
  const shownDays = isCurrentWeek ? days.filter(d => isoDateString(d) >= today) : days
  const byDay = useMemo(() => groupByDay(screenings), [screenings])

  const count = shownDays.reduce((n, d) => n + (byDay[isoDateString(d)]?.length ?? 0), 0)
  const countLabel = loading ? '…' : `${count} SHOWTIME${count === 1 ? '' : 'S'}`

  return (
    <section
      data-testid={`week-${isoDateString(weekStart)}`}
      data-week={isoDateString(weekStart)}
      aria-label={`Week of ${formatWeekRange(weekStart)}`}
      className="scroll-mt-4"
    >
      {phone ? <DayRail days={shownDays} today={today} /> : <header className="sticky top-0 z-10 bg-screen/95 backdrop-blur border-b-2 border-marquee py-2 flex items-baseline gap-3">
        <h2 className="font-serif text-lg font-bold text-cream">{formatWeekRange(weekStart)}</h2>
        {isCurrentWeek && (
          <span className="font-mono text-[10px] tracking-widest border border-marquee text-marquee px-1.5 py-0.5">
            THIS WEEK
          </span>
        )}
        <span className="ml-auto font-mono text-xs text-muted tracking-widest">{countLabel}</span>
      </header>}

      {error && (
        <div className="font-mono text-xs text-reel py-4">Could not load this week: {error}</div>
      )}

      {!error && (
        <ol>
          {shownDays.map(day => {
            const key = isoDateString(day)
            const dayScreenings = byDay[key] ?? []
            const isToday = key === today
            return (
              <li key={key} id={dayId(key)} data-testid={`day-${key}`} className={`py-3 border-b border-line max-sm:scroll-mt-16 max-sm:py-5 ${loading ? 'max-sm:min-h-screen' : ''}`}>
                <h3 className="font-mono text-xs tracking-widest mb-1 flex items-center gap-2 max-sm:font-display max-sm:text-xl max-sm:tracking-wide">
                  <span className={isToday ? 'text-marquee font-semibold max-sm:font-normal' : 'text-muted max-sm:text-cream'}>{phone ? formatDayLong(day) : formatDayHeading(day)}</span>
                  {isToday && !phone && <span className="text-marquee font-semibold">· TODAY</span>}
                  {!loading && dayScreenings.length > 0 && (
                    <span className="text-muted max-sm:ml-auto max-sm:font-mono max-sm:text-xs max-sm:tracking-normal">{phone ? `${dayScreenings.length} showtime${dayScreenings.length === 1 ? '' : 's'}` : `· ${dayScreenings.length}`}</span>
                  )}
                </h3>
                {loading ? (
                  <div className="font-mono text-xs text-muted">Loading…<span className="animate-pulse">▌</span></div>
                ) : dayScreenings.length === 0 ? (
                  <div className="font-mono text-xs text-muted/70 pl-1">— nothing listed</div>
                ) : (
                  <DayList screenings={dayScreenings} view={view} onSelect={onSelect} />
                )}
              </li>
            )
          })}
        </ol>
      )}

      {!error && !loading && count === 0 && hasFilters && (
        <div className="font-mono text-xs text-muted py-3">
          No screenings match your filters this week.{' '}
          <button onClick={onClearFilters} className="underline hover:text-marquee">Clear filters</button>
        </div>
      )}
    </section>
  )
}
