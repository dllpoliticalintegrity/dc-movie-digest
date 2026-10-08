import { Page } from '@/components/layout/Page'
import { SOURCES, THEATERS } from '@/lib/theaters'

export function AboutPage() {
  return (
    <Page>
      <h1 className="font-serif text-3xl font-bold text-cream">About</h1>
      <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
        DC Movie Digest is a daily-updated guide to repertory, art-house, museum and special film screenings
        around Washington, DC: the old prints, the restorations, the one-night-only shows that never make it
        onto the multiplex apps. It covers {THEATERS.length} theaters, from the Mall's free museum auditoriums to AFI Silver.
      </p>
      <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
        It is modeled on Los Angeles's <a href="https://www.revivalhouses.com/" target="_blank" rel="noreferrer" className="underline text-marquee">Revival Houses</a>.
        Showtimes are collected every morning straight from each theater's own listings and shown without
        editing, so a cancelled or sold-out show may still appear: always confirm with the box office.
      </p>
      <h2 className="font-serif text-xl font-semibold mt-6 text-cream">Sources</h2>
      <ul className="font-mono text-sm mt-2 space-y-1">
        {SOURCES.map(s => (
          <li key={s.key}>
            <a href={s.url} target="_blank" rel="noreferrer" className="underline text-muted hover:text-marquee">{s.name}</a>
          </li>
        ))}
      </ul>
      <h2 className="font-serif text-xl font-semibold mt-6 text-cream">Missing a theater?</h2>
      <p className="font-serif text-base mt-2 leading-relaxed text-cream/90">
        Adding a venue is one scraper and one entry in the theater registry; see the README in the repository.
      </p>
    </Page>
  )
}
