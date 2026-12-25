import { useState } from 'react'
import { formatWeekRange } from '@/lib/dates'
import { MonthPicker } from './MonthPicker'

export interface WeekPagerProps {
  weekStart: Date
  isCurrentWeek: boolean
  onPrev: () => void
  onNext: () => void
  onToday: () => void
  onPickDate: (day: Date) => void
  compact?: boolean
}

/** Previous / next week controls; the week label opens a month grid for jumping to any date. */
export function WeekPager({ weekStart, isCurrentWeek, onPrev, onNext, onToday, onPickDate, compact = false }: WeekPagerProps) {
  const [open, setOpen] = useState(false)
  return (
    <nav aria-label="week navigation" className="relative flex items-center gap-3 font-mono text-xs max-sm:gap-2">
      <button
        onClick={onPrev}
        aria-label="previous week"
        className="border border-line bg-card px-2 py-1 hover:border-marquee hover:text-marquee text-muted max-sm:flex max-sm:h-11 max-sm:w-11 max-sm:shrink-0 max-sm:items-center max-sm:justify-center max-sm:text-2xl max-sm:leading-none max-sm:text-marquee"
      >
        ◂<span className="max-sm:hidden"> prev</span>
      </button>
      <div className="flex-1 flex justify-center min-w-0">
        <button
          onClick={() => setOpen(o => !o)}
          aria-label="jump to date"
          aria-expanded={open}
          className="text-cream tracking-widest truncate hover:text-marquee underline decoration-dotted underline-offset-4 max-sm:h-11 max-sm:font-display max-sm:text-lg max-sm:tracking-wide max-sm:first-letter:uppercase"
        >
          {compact ? 'jump to date' : <><span className="max-sm:hidden">{formatWeekRange(weekStart).toUpperCase()}</span><span className="sm:hidden" aria-hidden>{formatWeekRange(weekStart).replace(/, \d{4}$/, '')}</span></>}
        </button>
      </div>
      {!isCurrentWeek && (
        <button onClick={onToday} className="underline text-muted hover:text-marquee max-sm:h-11 max-sm:px-1 max-sm:text-sm">Today</button>
      )}
      <button
        onClick={onNext}
        aria-label="next week"
        className="border border-line bg-card px-2 py-1 hover:border-marquee hover:text-marquee text-muted max-sm:flex max-sm:h-11 max-sm:w-11 max-sm:shrink-0 max-sm:items-center max-sm:justify-center max-sm:text-2xl max-sm:leading-none max-sm:text-marquee"
      >
        <span className="max-sm:hidden">next </span>▸
      </button>
      {open && (
        <MonthPicker
          weekStart={weekStart}
          onPick={day => { setOpen(false); onPickDate(day) }}
          onClose={() => setOpen(false)}
        />
      )}
    </nav>
  )
}
