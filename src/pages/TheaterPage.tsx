import { useParams, Link } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { EmptyState } from '@/components/layout/EmptyState'
import { THEATERS, theaterBySlug, areaBySlug, directionsUrl } from '@/lib/theaters'
import { formatMiles, nearbyTheaters, theaterAbout } from '@/lib/theaterInfo'
import { UpcomingAt } from './UpcomingAt'

export function TheaterPage() {
  const { slug } = useParams()
  const theater = slug ? theaterBySlug(slug) : undefined
  if (!theater) return <Page><EmptyState message="NOT FOUND" hint="No theater by that name." /></Page>
  const area = areaBySlug(theater.area)
  const about = theaterAbout(theater)
  const nearby = nearbyTheaters(theater, THEATERS)
  return (
    <Page>
      <Link to="/theaters" className="font-mono text-xs underline text-muted hover:text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:text-sm">← all theaters</Link>
      <h1 className="font-serif text-3xl font-bold text-cream max-sm:font-display max-sm:font-normal max-sm:leading-tight max-sm:tracking-wide mt-3">{theater.name}</h1>
      <div className="font-mono text-xs text-muted mt-2 max-sm:text-sm max-sm:leading-relaxed">
        {theater.address} · {theater.neighborhood}
        {area && <> · <Link to={`/areas/${area.slug}`} className="underline hover:text-marquee">{area.name}</Link></>}
      </div>
      <div className="font-mono text-xs mt-1 max-sm:mt-4 max-sm:flex max-sm:gap-2">
        <a href={directionsUrl(theater)} target="_blank" rel="noreferrer" className="underline text-marquee hover:text-cream sm:mr-4 max-sm:flex max-sm:min-h-12 max-sm:flex-1 max-sm:items-center max-sm:justify-center max-sm:bg-marquee max-sm:text-sm max-sm:font-semibold max-sm:text-screen max-sm:no-underline max-sm:capitalize max-sm:active:bg-cream">directions<span className="max-sm:hidden"> →</span></a>
        <a href={theater.url} target="_blank" rel="noreferrer" className="underline text-marquee hover:text-cream max-sm:flex max-sm:min-h-12 max-sm:flex-1 max-sm:items-center max-sm:justify-center max-sm:border max-sm:border-marquee max-sm:text-sm max-sm:no-underline max-sm:capitalize">website →</a>
      </div>
      {about && <p className="font-serif text-base mt-3 text-cream/90">{about}</p>}
      <UpcomingAt theaters={[theater.slug]} showTheater={false} website={theater.url} />
      {nearby.length > 0 && (
        <section>
          <h2 className="font-mono text-[10px] uppercase tracking-widest text-marquee border-b border-line pb-1 max-sm:font-display max-sm:text-xl max-sm:normal-case max-sm:tracking-wide mt-8">Nearby theaters</h2>
          <ul className="divide-y divide-dashed divide-line">
            {nearby.map(({ theater: t, miles }) => (
              <li key={t.slug} className="relative flex items-baseline justify-between gap-3 py-2 max-sm:min-h-14 max-sm:items-center">
                <Link to={`/theaters/${t.slug}`} className="font-serif text-base text-cream hover:text-marquee max-sm:after:absolute max-sm:after:inset-0">{t.name}</Link>
                <span className="font-mono text-[11px] text-muted shrink-0 max-sm:text-xs">{formatMiles(miles)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  )
}
