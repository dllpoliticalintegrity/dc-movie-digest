import type { ScreeningRow } from '@/lib/supabase-types'
import { formatTime } from '@/lib/dates'
import { theaterName } from '@/lib/theaters'
import { FormatBadge } from './FormatBadge'
import { ScreeningLink } from './ScreeningLink'

/** One compact row in the flat list view: time · title (year) · theater · format. */
export function ScreeningLine({ s, onClick, showTheater = true }: { s: ScreeningRow; onClick: () => void; showTheater?: boolean }) {
  return (
    <li>
      <ScreeningLink
        s={s}
        onOpen={onClick}
        className="flex items-baseline gap-3 w-full text-left border-b border-line px-1 py-1.5 hover:bg-card"
      >
        <span className="font-mono text-[11px] text-marquee whitespace-nowrap min-w-[56px]">{formatTime(s.start_at)}</span>
        <span className="flex-1 min-w-0">
          <span className="font-serif text-sm text-cream">{s.title}</span>
          {s.film_year && <span className="font-mono text-[10px] text-muted ml-1.5">{s.film_year}</span>}
          {s.director && <span className="font-mono text-[10px] text-muted ml-1.5 hidden sm:inline">dir. {s.director}</span>}
        </span>
        {showTheater && <span className="font-mono text-[10px] text-muted whitespace-nowrap">{theaterName(s.theater)}</span>}
        <FormatBadge format={s.format} />
      </ScreeningLink>
    </li>
  )
}
