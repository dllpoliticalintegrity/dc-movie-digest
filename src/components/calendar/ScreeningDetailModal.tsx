import { Link } from 'react-router-dom'
import type { ScreeningRow } from '@/lib/supabase-types'
import { directionsUrl, theaterBySlug } from '@/lib/theaters'
import { formatLabel } from '@/lib/formats'
import { filmTitle } from '@/lib/films'
import { filmPath } from '@/lib/filmPages'
import { formatDateline } from '@/lib/dates'
import { Dialog } from '@/components/layout/Dialog'

/** One screening as a ticket: the film, when and where, and the way to the box office on the stub. */
export function ScreeningDetailModal({ screening, onClose }: { screening: ScreeningRow | null; onClose: () => void }) {
  if (!screening) return null
  const theater = theaterBySlug(screening.theater)
  const facts = [
    screening.director ? `dir. ${screening.director}` : null,
    screening.runtime_min ? `${screening.runtime_min} min` : null,
    formatLabel(screening.format),
    screening.cost_text,
  ].filter(Boolean).join(' · ')
  const page = filmPath([screening])
  const cta = 'underline text-marquee hover:text-cream max-sm:flex max-sm:min-h-12 max-sm:flex-1 max-sm:items-center max-sm:justify-center max-sm:bg-marquee max-sm:text-base max-sm:font-semibold max-sm:text-screen max-sm:no-underline max-sm:active:bg-cream'

  return (
    <Dialog
      labelledBy="screening-title"
      onClose={onClose}
      testId="modal-backdrop"
      wide
      footer={
        <div className="flex items-baseline gap-4 font-mono text-xs max-sm:items-center">
          {screening.url ? (
            <a href={screening.url} target="_blank" rel="noreferrer" className={cta}>Tickets & details →</a>
          ) : theater ? (
            <a href={theater.url} target="_blank" rel="noreferrer" className={cta}>Theater website →</a>
          ) : null}
          <Link to={`/screening/${screening.id}`} className="text-muted underline hover:text-cream max-sm:flex max-sm:min-h-12 max-sm:items-center max-sm:px-2 max-sm:first-letter:uppercase">permalink</Link>
        </div>
      }
    >
      {screening.series && <div className="font-mono text-[10px] uppercase tracking-widest text-marquee pr-10 max-sm:text-xs max-sm:normal-case max-sm:tracking-normal">{screening.series}</div>}
      <h2 id="screening-title" className="font-serif text-2xl font-bold text-cream pr-10">{filmTitle(screening)}</h2>
      {facts && <div className="font-mono text-xs text-muted mt-1">{facts}</div>}
      <div className="font-mono text-xs text-cream mt-3 tracking-wider max-sm:mt-4 max-sm:text-balance max-sm:font-display max-sm:text-xl max-sm:tracking-wide max-sm:text-marquee">{formatDateline(screening.start_at)}</div>
      {theater && (
        <div className="font-mono text-xs text-muted mt-1 max-sm:mt-2 max-sm:text-sm max-sm:leading-relaxed">
          <Link to={`/theaters/${theater.slug}`} className="underline hover:text-marquee max-sm:text-cream">{theater.name}</Link>
          {' · '}{theater.address}
          <a href={directionsUrl(theater)} target="_blank" rel="noreferrer" className="sm:hidden flex min-h-11 w-fit items-center text-marquee underline">Get directions</a>
        </div>
      )}
      {screening.description && <p className="font-serif text-base mt-4 leading-relaxed text-cream/90 max-sm:mt-2">{screening.description}</p>}
      {page && (
        <Link to={page} className="mt-4 inline-block font-mono text-xs underline text-muted hover:text-marquee max-sm:mt-2 max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:text-sm">all showtimes for this film →</Link>
      )}
    </Dialog>
  )
}
