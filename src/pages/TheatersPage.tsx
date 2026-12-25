import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { Page } from '@/components/layout/Page'
import { AREAS, THEATERS, ALL_THEATERS } from '@/lib/theaters'

export function TheatersPage() {
  const pending = ALL_THEATERS.filter(t => !THEATERS.includes(t))
  return (
    <Page>
      <h1 className="font-serif text-3xl font-bold text-cream max-sm:font-display max-sm:font-normal max-sm:leading-tight max-sm:tracking-wide">Theaters</h1>
      <p className="font-serif text-base mt-2 text-cream/90">
        Every screen whose listings feed this site, grouped by area. Pick a theater for its upcoming schedule,
        or <Link to="/map" className="underline text-marquee">explore them on the map</Link>.
      </p>
      {AREAS.map(area => {
        const list = THEATERS.filter(t => t.area === area.slug)
        if (list.length === 0) return null
        return (
          <section key={area.slug} className="mt-6 max-sm:mt-8">
            <h2 className="font-mono text-[10px] uppercase tracking-widest text-marquee border-b border-line pb-1 max-sm:font-display max-sm:text-xl max-sm:normal-case max-sm:tracking-wide">
              <Link to={`/areas/${area.slug}`} className="hover:underline max-sm:flex max-sm:min-h-11 max-sm:items-end">{area.name}</Link>
            </h2>
            <ul className="mt-2 space-y-2 max-sm:mt-0 max-sm:space-y-0 max-sm:divide-y max-sm:divide-line">
              {list.map(t => (
                <li key={t.slug} className="relative flex items-baseline gap-3 flex-wrap max-sm:min-h-14 max-sm:flex-col max-sm:justify-center max-sm:gap-0.5 max-sm:py-2.5 max-sm:pr-8 max-sm:active:bg-card">
                  <Link to={`/theaters/${t.slug}`} className="font-serif text-base text-cream underline decoration-line hover:decoration-marquee max-sm:text-lg max-sm:leading-snug max-sm:no-underline max-sm:after:absolute max-sm:after:inset-0">{t.name}</Link>
                  <span className="font-mono text-[10px] text-muted max-sm:text-xs">{t.neighborhood}{t.kind === 'outdoor' ? ' · outdoor' : ''}</span>
                  <ChevronRight size={18} aria-hidden className="sm:hidden absolute right-0 top-1/2 -translate-y-1/2 text-marquee" />
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      {pending.length > 0 && (
        <section className="mt-8">
          <h2 className="font-mono text-[10px] uppercase tracking-widest text-muted border-b border-line pb-1">Not yet covered</h2>
          <ul className="mt-2 font-mono text-xs text-muted space-y-1">
            {pending.map(t => <li key={t.slug}><a href={t.url} target="_blank" rel="noreferrer" className="underline">{t.name}</a> — {t.neighborhood}</li>)}
          </ul>
        </section>
      )}
    </Page>
  )
}
