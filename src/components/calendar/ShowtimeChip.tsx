import type { ScreeningRow } from '@/lib/supabase-types'
import { formatTime, isPast } from '@/lib/dates'
import { theaterName } from '@/lib/theaters'
import { FormatBadge } from './FormatBadge'
import { ScreeningLink } from './ScreeningLink'

/** One showtime: "7:00pm · AFI Silver [35mm]" — a link to the screening that a click opens as the detail modal. */
export function ShowtimeChip({ s, onClick, showTheater = true, note }: { s: ScreeningRow; onClick: () => void; showTheater?: boolean; note?: string | null }) {
  return (
    <ScreeningLink
      s={s}
      onOpen={onClick}
      className={`inline-flex items-baseline gap-1.5 border border-line bg-card px-2 py-1 hover:border-marquee text-left ${isPast(s.start_at) ? 'opacity-50' : ''}`}
      title={s.series ?? undefined}
    >
      <span className="font-mono text-xs text-marquee">{formatTime(s.start_at)}</span>
      {showTheater && <span className="font-mono text-[11px] text-cream">{theaterName(s.theater)}</span>}
      <FormatBadge format={s.format} />
      {note && <span className="font-mono text-[10px] text-muted">{note}</span>}
    </ScreeningLink>
  )
}
