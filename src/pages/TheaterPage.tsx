import { useParams, Link } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { EmptyState } from '@/components/layout/EmptyState'
import { theaterBySlug, areaBySlug, directionsUrl } from '@/lib/theaters'
import { UpcomingAt } from './UpcomingAt'

export function TheaterPage() {
  const { slug } = useParams()
  const theater = slug ? theaterBySlug(slug) : undefined
  if (!theater) return <Page><EmptyState message="NOT FOUND" hint="No theater by that name." /></Page>
  const area = areaBySlug(theater.area)
  return (
    <Page>
      <Link to="/theaters" className="font-mono text-xs underline text-muted hover:text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:text-sm">← all theaters</Link>
      <h1 className="font-serif text-3xl font-bold text-cream max-sm:font-display max-sm:font-normal max-sm:leading-tight max-sm:tracking-wide mt-3">{theater.name}</h1>
      <div className="font-mono text-xs text-muted mt-2 max-sm:text-sm max-sm:leading-relaxed">
        {theater.address} · {theater.neighborhood}
        {area && <> · <Link to={`/areas/${area.slug}`} className="underline hover:text-marquee">{area.name}</Link></>}
      </div>
      <div className="font-mono text-xs mt-1 max-sm:mt-4 max-sm:flex max-sm:gap-2">
        <a href={directionsUrl(theater)} target="_blank" rel="noreferrer" className="sm:hidden flex min-h-12 flex-1 items-center justify-center bg-marquee text-sm font-semibold text-screen active:bg-cream">Directions</a>
        <a href={theater.url} target="_blank" rel="noreferrer" className="underline text-marquee hover:text-cream max-sm:flex max-sm:min-h-12 max-sm:flex-1 max-sm:items-center max-sm:justify-center max-sm:border max-sm:border-marquee max-sm:text-sm max-sm:no-underline max-sm:first-letter:uppercase">website →</a>
      </div>
      {theater.notes && <p className="font-serif text-base mt-3 text-cream/90">{theater.notes}</p>}
      <h2 className="font-mono text-[10px] uppercase tracking-widest text-marquee border-b border-line pb-1 max-sm:font-display max-sm:text-xl max-sm:normal-case max-sm:tracking-wide mt-6">Upcoming</h2>
      <UpcomingAt theaters={[theater.slug]} showTheater={false} />
    </Page>
  )
}
