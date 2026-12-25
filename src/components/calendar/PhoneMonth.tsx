import { useMemo, useState } from 'react'
import type { ScreeningRow } from '@/lib/supabase-types'
import { formatDayLong, isoDateString, monthGrid, todayStamp } from '@/lib/dates'
import { groupByDay } from '@/lib/films'
import { FILM_GAUGES } from '@/lib/formats'
import { DayList } from './DayList'

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/**
 * The month on a phone: the whole month as a grid that fits the screen, a
 * bulb under each day with something on (red when there is a film print),
 * and the chosen day's films below. It opens on today, or on the first day
 * with screenings in any other month.
 */
export function PhoneMonth({ year, month, screenings, loading, onSelect }: {
  year: number
  month: number   // 0-based
  screenings: ScreeningRow[]
  loading: boolean
  onSelect: (s: ScreeningRow) => void
}) {
  const days = useMemo(() => monthGrid(year, month).flat(), [year, month])
  const byDay = useMemo(() => groupByDay(screenings), [screenings])
  const [picked, setPicked] = useState<string | null>(null)
  const today = isoDateString(todayStamp())
  const inMonth = days.filter(d => d.getUTCMonth() === month).map(isoDateString)
  const chosen = picked ?? (inMonth.includes(today) ? today : inMonth.find(k => byDay[k]?.length) ?? inMonth[0])
  const list = byDay[chosen] ?? []

  return (
    <div data-testid="phone-month">
      <div className="grid grid-cols-7 text-center font-mono text-xs text-muted" aria-hidden>
        {DOW.map((d, i) => <div key={i} className="py-1.5">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map(d => {
          const key = isoDateString(d)
          if (d.getUTCMonth() !== month) return <div key={key} aria-hidden />
          const rows = byDay[key] ?? []
          const print = rows.some(s => s.format !== null && FILM_GAUGES.has(s.format))
          const on = key === chosen
          return (
            <button
              key={key}
              type="button"
              onClick={() => setPicked(key)}
              aria-pressed={on}
              aria-label={`${formatDayLong(d)}: ${rows.length} showtime${rows.length === 1 ? '' : 's'}${print ? ', film prints' : ''}`}
              className={`flex h-12 flex-col items-center justify-center gap-1.5 border font-mono text-base ${
                on ? 'border-marquee bg-marquee font-semibold text-screen'
                  : key === today ? 'border-marquee text-marquee'
                  : key < today || rows.length === 0 ? 'border-line text-muted' : 'border-line bg-card text-cream'}`}
            >
              <span className="leading-none">{d.getUTCDate()}</span>
              <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${rows.length === 0 ? 'bg-transparent' : print ? 'bg-reel' : on ? 'bg-screen' : 'bg-marquee'}`} />
            </button>
          )
        })}
      </div>
      <div className="mt-2 flex gap-4 font-mono text-[11px] text-muted" aria-hidden>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-marquee" />Screenings</span>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-reel" />Includes a film print</span>
      </div>

      <section className={`mt-6 ${loading ? 'min-h-screen' : ''}`}>
        <h3 className="border-b border-marquee/60 pb-2 font-display text-xl tracking-wide text-marquee">
          {formatDayLong(new Date(chosen + 'T00:00:00Z'))}
        </h3>
        {loading ? <p className="py-4 font-mono text-sm text-muted">Loading showtimes…</p>
          : list.length === 0 ? <p className="py-4 font-serif text-base text-muted">Nothing listed this day. Pick a day with a lit bulb.</p>
          : <DayList screenings={list} view="films" onSelect={onSelect} />}
      </section>
    </div>
  )
}
