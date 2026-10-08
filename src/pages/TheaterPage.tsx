import { useParams, Link } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { EmptyState } from '@/components/layout/EmptyState'
import { theaterBySlug, areaBySlug } from '@/lib/theaters'
import { UpcomingAt } from './UpcomingAt'

export function TheaterPage() {
  const { slug } = useParams()
  const theater = slug ? theaterBySlug(slug) : undefined
  if (!theater) return <Page><EmptyState message="NOT FOUND" hint="No theater by that name." /></Page>
  const area = areaBySlug(theater.area)
  return (
    <Page>
      <Link to="/theaters" className="font-mono text-xs underline text-muted hover:text-marquee">← all theaters</Link>
      <h1 className="font-serif text-3xl font-bold text-cream mt-3">{theater.name}</h1>
      <div className="font-mono text-xs text-muted mt-2">
        {theater.address} · {theater.neighborhood}
        {area && <> · <Link to={`/areas/${area.slug}`} className="underline hover:text-marquee">{area.name}</Link></>}
      </div>
      <div className="font-mono text-xs mt-1">
        <a href={theater.url} target="_blank" rel="noreferrer" className="underline text-marquee hover:text-cream">website →</a>
      </div>
      {theater.notes && <p className="font-serif text-base mt-3 text-cream/90">{theater.notes}</p>}
      <h2 className="font-mono text-[10px] uppercase tracking-widest text-marquee border-b border-line pb-1 mt-6">Upcoming</h2>
      <UpcomingAt theaters={[theater.slug]} showTheater={false} />
    </Page>
  )
}
