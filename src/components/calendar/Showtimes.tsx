import { useState } from 'react'
import type { ScreeningRow } from '@/lib/supabase-types'
import { formatTime, isPast } from '@/lib/dates'
import { FILM_GAUGES, formatLabel } from '@/lib/formats'
import { theaterName } from '@/lib/theaters'
import { useIsPhone } from '@/hooks/useIsPhone'
import { FormatBadge } from './FormatBadge'
import { ScreeningLink } from './ScreeningLink'
import { ShowtimeChip } from './ShowtimeChip'

/** Digital projection is the norm; on a phone only the formats worth travelling for get a badge. */
const worthNaming = (format: string | null) => format !== null && (FILM_GAUGES.has(format) || format === 'imax')

const FOLD_AT = 2

/**
 * A film's showtimes on one day. From tablets up, a run of chips each naming
 * its theater; on phones, one line per theater with its times as ticket
 * stubs, so a film at six theaters does not become twenty chips to read.
 * `fold` shows the first two theaters there and the rest on request.
 */
export function Showtimes({ showtimes, onSelect, showTheater = true, fold = false, note }: {
  showtimes: ScreeningRow[]; onSelect: (s: ScreeningRow) => void; showTheater?: boolean; fold?: boolean
  /** what sets a showtime apart from the film's others: "subtitled", "open captions" */
  note?: (s: ScreeningRow) => string | null
}) {
  const phone = useIsPhone()
  const [unfolded, setUnfolded] = useState(false)
  if (!phone) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {showtimes.map(s => <ShowtimeChip key={s.id} s={s} onClick={() => onSelect(s)} showTheater={showTheater} note={note?.(s)} />)}
      </div>
    )
  }
  const byTheater = new Map<string, ScreeningRow[]>()
  for (const s of showtimes) byTheater.set(s.theater, [...(byTheater.get(s.theater) ?? []), s])
  const all = Array.from(byTheater)
  // one theater is never worth hiding behind a button of the same height
  const shown = fold && !unfolded && all.length > FOLD_AT + 1 ? all.slice(0, FOLD_AT) : all
  const hidden = all.length - shown.length
  return (
    <ul className="space-y-3">
      {shown.map(([theater, list]) => (
        <li key={theater}>
          {showTheater && <div className="font-mono text-xs text-cream/80 mb-1.5">{theaterName(theater)}</div>}
          <div className="flex flex-wrap gap-2">
            {list.map(s => (
              <ScreeningLink
                key={s.id}
                s={s}
                onOpen={onSelect}
                label={[formatTime(s.start_at), theaterName(theater), worthNaming(s.format) ? formatLabel(s.format) : null, note?.(s)].filter(Boolean).join(', ')}
                className={`inline-flex min-h-11 min-w-[4.5rem] items-center justify-center gap-1.5 border border-dashed border-marquee/50 bg-screen px-3 font-mono text-sm text-marquee active:bg-marquee active:text-screen ${isPast(s.start_at) ? 'opacity-50' : ''}`}
              >
                {formatTime(s.start_at)}
                {worthNaming(s.format) && <FormatBadge format={s.format} />}
                {note?.(s) && <span className="text-xs text-muted">{note(s)}</span>}
              </ScreeningLink>
            ))}
          </div>
        </li>
      ))}
      {hidden > 0 && (
        <li>
          <button type="button" onClick={() => setUnfolded(true)} className="min-h-11 font-mono text-sm text-marquee underline">
            {hidden} more theaters
          </button>
        </li>
      )}
    </ul>
  )
}
