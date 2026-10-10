import { Page } from '@/components/layout/Page'
import { SubstackEmbed } from '@/components/newsletter/SubstackEmbed'
import { SITE, SUBSTACK_URL } from '@/lib/site'

export function NewsletterPage() {
  return (
    <Page>
      <div className="font-mono text-[10px] uppercase tracking-widest text-marquee">Every Thursday morning</div>
      <h1 className="font-serif text-3xl font-bold text-cream mt-1">The {SITE.name} newsletter</h1>
      <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
        One email a week with the films worth leaving the house for: the 35mm and 70mm prints, the restorations,
        the museum and festival screenings, and the one-night-only shows at DC's repertory houses, each with its
        showtimes for the week ahead. AMC and Regal appear only for their re-releases and special events.
      </p>
      <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
        It is written from the same listings as this site, published through Substack, and free.
      </p>
      <div className="mt-6">
        {SUBSTACK_URL ? (
          <>
            <SubstackEmbed />
            <p className="font-mono text-xs text-muted mt-4">
              Past issues: <a href={`${SUBSTACK_URL}/archive`} target="_blank" rel="noreferrer" className="underline hover:text-marquee">{SUBSTACK_URL.replace('https://', '')}</a>
            </p>
          </>
        ) : (
          <div className="border border-line bg-card p-4 font-mono text-xs text-muted">
            The newsletter is almost ready. Check back soon for the signup form.
          </div>
        )}
      </div>
    </Page>
  )
}
