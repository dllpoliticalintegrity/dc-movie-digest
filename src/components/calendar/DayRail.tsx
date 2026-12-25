import { useEffect, useRef, useState } from 'react'
import { dayId, isoDateString } from '@/lib/dates'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Phones: the week's days as a strip of tickets that stays on screen; a tap jumps to the day, and scrolling lights the day in view. */
export function DayRail({ days, today }: { days: Date[]; today: string }) {
  const [active, setActive] = useState(() => isoDateString(days[0]))
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    const keys = days.map(isoDateString)
    let frame = 0
    const measure = () => {
      frame = 0
      const edge = (ref.current?.getBoundingClientRect().bottom ?? 0) + 24
      const past = keys.filter(k => (document.getElementById(dayId(k))?.getBoundingClientRect().top ?? Infinity) <= edge)
      setActive(past.at(-1) ?? keys[0])
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(measure) }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [days])

  return (
    <nav ref={ref} aria-label="days" className="sticky top-0 z-10 -mx-4 border-b border-marquee/60 bg-screen px-4 py-2">
      <ul className="flex gap-1.5">
        {days.map(d => {
          const key = isoDateString(d)
          const on = key === active
          return (
            <li key={key} className="flex-1 max-w-20">
              <a
                href={`#${dayId(key)}`}
                onClick={e => { e.preventDefault(); document.getElementById(dayId(key))?.scrollIntoView() }}
                aria-current={on ? 'true' : undefined}
                className={`flex h-12 flex-col items-center justify-center border font-mono ${on ? 'border-marquee bg-marquee text-screen' : 'border-line bg-card text-cream'}`}
              >
                <span className={`text-[11px] leading-none ${on ? '' : key === today ? 'text-marquee' : 'text-muted'}`}>{key === today ? 'Today' : DOW[d.getUTCDay()]}</span>
                <span className="mt-1 text-base font-semibold leading-none">{d.getUTCDate()}</span>
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
