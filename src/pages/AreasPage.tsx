import { Link } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { AREAS, theatersInArea } from '@/lib/theaters'

export function AreasPage() {
  return (
    <Page>
      <h1 className="font-serif text-3xl font-bold text-cream">Areas</h1>
      <p className="font-serif text-base mt-2 text-cream/90">
        Want to know what's showing near you? Pick a part of town:
      </p>
      <ul className="mt-6 space-y-4">
        {AREAS.map(a => {
          const list = theatersInArea(a.slug)
          return (
            <li key={a.slug} className="border border-line bg-card p-4 hover:border-marquee">
              <Link to={`/areas/${a.slug}`} className="font-serif text-xl text-cream">
                <span className="font-mono text-[10px] uppercase tracking-widest text-muted block">Movies in</span>
                {a.name}
              </Link>
              {a.blurb && <p className="font-serif text-sm text-cream/80 mt-1">{a.blurb}</p>}
              <div className="font-mono text-[10px] text-muted mt-2">
                {list.length === 0 ? 'no theaters listed yet' : list.map(t => t.short_name).join(' · ')}
              </div>
            </li>
          )
        })}
      </ul>
    </Page>
  )
}
