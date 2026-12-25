import { useParams, Link } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { EmptyState } from '@/components/layout/EmptyState'
import { areaBySlug, chainList, theatersInArea } from '@/lib/theaters'
import { UpcomingAt } from './UpcomingAt'

export function AreaPage() {
  const { slug } = useParams()
  const area = slug ? areaBySlug(slug) : undefined
  if (!area) return <Page><EmptyState message="NOT FOUND" hint="No area by that name." /></Page>
  const theaters = theatersInArea(area.slug)
  return (
    <Page>
      <Link to="/areas" className="font-mono text-xs underline text-muted hover:text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:text-sm">← all areas</Link>
      <h1 className="font-serif text-3xl font-bold text-cream max-sm:font-display max-sm:font-normal max-sm:leading-tight max-sm:tracking-wide mt-3">Movies in {area.name}</h1>
      {area.blurb && <p className="font-serif text-base mt-2 text-cream/90">{area.blurb}</p>}
      <ul className="font-mono text-xs mt-3 flex flex-wrap gap-x-4 gap-y-1 max-sm:gap-2">
        {theaters.map(t => (
          <li key={t.slug}><Link to={`/theaters/${t.slug}`} className="underline text-muted hover:text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:border max-sm:border-line max-sm:bg-card max-sm:px-3 max-sm:text-sm max-sm:text-cream max-sm:no-underline">{t.short_name}</Link></li>
        ))}
      </ul>
      <h2 className="font-mono text-[10px] uppercase tracking-widest text-marquee border-b border-line pb-1 max-sm:font-display max-sm:text-xl max-sm:normal-case max-sm:tracking-wide mt-6">Upcoming</h2>
      {theaters.length === 0
        ? <EmptyState message="NO THEATERS YET" hint="No covered theater in this area." />
        : <UpcomingAt theaters={theaters.map(t => t.slug)} showTheater multiplex="specials" />}
      {theaters.some(t => t.multiplex) && (
        <p className="font-mono text-[10px] text-muted mt-4 max-sm:text-xs">
          {chainList()} theaters show only their special screenings here (re-releases, series, events, film prints); each theater&apos;s own page lists every showtime.
        </p>
      )}
    </Page>
  )
}
