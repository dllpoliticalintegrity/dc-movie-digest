import { Link } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { AREAS, THEATERS, ALL_THEATERS } from '@/lib/theaters'

export function TheatersPage() {
  const pending = ALL_THEATERS.filter(t => !THEATERS.includes(t))
  return (
    <Page>
      <h1 className="font-serif text-3xl font-bold text-cream">Theaters</h1>
      <p className="font-serif text-base mt-2 text-cream/90">
        Every screen whose listings feed this site, grouped by area. Click a theater for its upcoming schedule,
        or <Link to="/map" className="underline text-marquee">explore them on the map</Link>.
      </p>
      {AREAS.map(area => {
        const list = THEATERS.filter(t => t.area === area.slug)
        if (list.length === 0) return null
        return (
          <section key={area.slug} className="mt-6">
            <h2 className="font-mono text-[10px] uppercase tracking-widest text-marquee border-b border-line pb-1">
              <Link to={`/areas/${area.slug}`} className="hover:underline">{area.name}</Link>
            </h2>
            <ul className="mt-2 space-y-2">
              {list.map(t => (
                <li key={t.slug} className="flex items-baseline gap-3 flex-wrap">
                  <Link to={`/theaters/${t.slug}`} className="font-serif text-base text-cream underline decoration-line hover:decoration-marquee">{t.name}</Link>
                  <span className="font-mono text-[10px] text-muted">{t.neighborhood}{t.kind === 'outdoor' ? ' · outdoor' : ''}</span>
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
