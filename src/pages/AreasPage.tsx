import { Link } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { AREAS, theatersInArea } from '@/lib/theaters'

export function AreasPage() {
  return (
    <Page>
      <h1 className="font-serif text-3xl font-bold text-cream max-sm:font-display max-sm:font-normal max-sm:leading-tight max-sm:tracking-wide">Areas</h1>
      <p className="font-serif text-base mt-2 text-cream/90">
        Want to know what's showing near you? Pick a part of town:
      </p>
      <ul className="mt-6 space-y-4 max-sm:space-y-3">
        {AREAS.map(a => {
          const list = theatersInArea(a.slug)
          return (
            <li key={a.slug} className="relative border border-line bg-card p-4 hover:border-marquee max-sm:active:border-marquee">
              <Link to={`/areas/${a.slug}`} className="font-serif text-xl text-cream max-sm:after:absolute max-sm:after:inset-0">
                <span className="font-mono text-[10px] uppercase tracking-widest text-muted block max-sm:text-xs max-sm:normal-case max-sm:tracking-normal">Movies in</span>
                {a.name}
              </Link>
              {a.blurb && <p className="font-serif text-sm text-cream/80 mt-1 max-sm:text-base">{a.blurb}</p>}
              <div className="font-mono text-[10px] text-muted mt-2 max-sm:text-xs max-sm:leading-relaxed">
                {list.length === 0 ? 'no theaters listed yet' : list.map(t => t.short_name).join(' · ')}
              </div>
            </li>
          )
        })}
      </ul>
    </Page>
  )
}
