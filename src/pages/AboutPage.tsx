import { Page } from '@/components/layout/Page'
import { SOURCES, THEATERS } from '@/lib/theaters'
import { SITE } from '@/lib/site'
import { ABOUT_ADD_THEATER, ABOUT_METHOD, ABOUT_REVIVAL_HOUSES_URL, aboutLead } from '@/lib/about'

export function AboutPage() {
  return (
    <Page>
      <h1 className="font-serif text-3xl font-bold text-cream max-sm:font-display max-sm:font-normal max-sm:leading-tight max-sm:tracking-wide">About</h1>
      <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
        {aboutLead(SITE.name, THEATERS.length)}
      </p>
      <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
        It is modeled on Los Angeles's <a href={ABOUT_REVIVAL_HOUSES_URL} target="_blank" rel="noreferrer" className="underline text-marquee">Revival Houses</a>.{' '}
        {ABOUT_METHOD}
      </p>
      <h2 className="font-serif text-xl font-semibold mt-6 text-cream">Sources</h2>
      <ul className="font-mono text-sm mt-2 space-y-1 max-sm:space-y-0">
        {SOURCES.map(s => (
          <li key={s.key}>
            <a href={s.url} target="_blank" rel="noreferrer" className="underline text-muted hover:text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">{s.name}</a>
          </li>
        ))}
      </ul>
      <h2 className="font-serif text-xl font-semibold mt-6 text-cream">Missing a theater?</h2>
      <p className="font-serif text-base mt-2 leading-relaxed text-cream/90">
        {ABOUT_ADD_THEATER}
      </p>
    </Page>
  )
}
