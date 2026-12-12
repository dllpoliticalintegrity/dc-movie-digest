import { Link } from 'react-router-dom'
import type { Theater } from '@/lib/theaters'
import { useNextScreenings } from '@/hooks/useNextScreenings'
import { DC_TIMEZONE, formatTime } from '@/lib/dates'
import { formatLabel } from '@/lib/formats'

const DAY = new Intl.DateTimeFormat('en-US', { timeZone: DC_TIMEZONE, weekday: 'short', month: 'short', day: 'numeric' })

/** Popup body for a theater marker: where it is and what's on next. */
export function TheaterPopup({ theater, covered, cluster }: { theater: Theater; covered: boolean; cluster: string | null }) {
  return (
    <div className="font-mono text-[11px] min-w-[220px]">
      <div className="font-serif text-base text-cream leading-tight">{theater.name}</div>
      <div className="text-muted mt-0.5">{theater.address}</div>
      {cluster && <div className="text-muted/80 mt-0.5">{cluster}</div>}
      {covered ? <NextUp slug={theater.slug} /> : <div className="text-muted mt-2">No listings yet.</div>}
      <div className="mt-2 flex gap-3">
        {covered && <Link to={`/theaters/${theater.slug}`} className="underline text-marquee">schedule →</Link>}
        <a href={theater.url} target="_blank" rel="noreferrer" className="underline text-muted">website</a>
      </div>
    </div>
  )
}

function NextUp({ slug }: { slug: string }) {
  const { screenings, loading } = useNextScreenings(slug)
  if (loading) return <div className="text-muted mt-2">Loading…</div>
  if (screenings.length === 0) return <div className="text-muted mt-2">Nothing listed right now.</div>
  return (
    <ul className="mt-2 space-y-0.5">
      {screenings.map(s => (
        <li key={s.id} className="flex gap-1.5">
          <span className="text-marquee whitespace-nowrap">{DAY.format(new Date(s.start_at))} {formatTime(s.start_at)}</span>
          <span className="text-cream truncate">{s.title}</span>
          {s.format && <span className="text-muted whitespace-nowrap">{formatLabel(s.format)}</span>}
        </li>
      ))}
    </ul>
  )
}
