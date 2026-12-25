import { useMemo, useState } from 'react'
import { useScreenings } from '@/hooks/useScreenings'
import type { ScreeningRow } from '@/lib/supabase-types'
import { addDays, formatDayLong, localMidnightIso, todayStamp } from '@/lib/dates'
import { groupByDay } from '@/lib/films'
import { DayList } from '@/components/calendar/DayList'
import { ScreeningDetailModal } from '@/components/calendar/ScreeningDetailModal'
import { EmptyState } from '@/components/layout/EmptyState'
import type { MultiplexMode } from '@/lib/theaters'

const DAYS_AHEAD = 60

/** Every upcoming screening at the given theaters, grouped by day (used by theater and area pages). */
export function UpcomingAt({ theaters, showTheater, multiplex = 'all' }: { theaters: string[]; showTheater: boolean; multiplex?: MultiplexMode }) {
  const from = useMemo(() => localMidnightIso(todayStamp()), [])
  const to = useMemo(() => localMidnightIso(addDays(todayStamp(), DAYS_AHEAD)), [])
  const { screenings, loading, error } = useScreenings({ from, to, theaters, multiplex })
  const byDay = useMemo(() => groupByDay(screenings), [screenings])
  const [open, setOpen] = useState<ScreeningRow | null>(null)
  const days = Object.keys(byDay).sort()

  if (loading) return <div className="font-mono text-xs text-muted py-4 max-sm:min-h-screen">Loading…<span className="animate-pulse">▌</span></div>
  if (error) return <div className="font-mono text-xs text-reel py-4">Could not load screenings: {error}</div>
  if (days.length === 0) return <EmptyState message="NOTHING LISTED" hint={`No screenings in the next ${DAYS_AHEAD} days.`} />

  return (
    <>
      <ol>
        {days.map(key => (
          <li key={key} data-testid={`day-${key}`} className="py-3 border-b border-line max-sm:py-5">
            <h3 className="font-mono text-xs tracking-widest text-muted mb-1 uppercase max-sm:font-display max-sm:text-lg max-sm:normal-case max-sm:tracking-wide max-sm:text-cream">{formatDayLong(new Date(key + 'T00:00:00Z'))}</h3>
            <DayList screenings={byDay[key]} view="films" onSelect={setOpen} showTheater={showTheater} />
          </li>
        ))}
      </ol>
      <ScreeningDetailModal screening={open} onClose={() => setOpen(null)} />
    </>
  )
}
