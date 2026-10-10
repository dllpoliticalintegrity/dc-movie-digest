import { useSearchParams } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { SignupForm } from '@/components/newsletter/SignupForm'
import { NEWSLETTER_ARCHIVE_URL, NEWSLETTER_ENABLED, SITE } from '@/lib/site'

/** Buttondown sends people back here after they sign up (?status=pending) and after they confirm (?status=confirmed). */
function StatusNote({ status }: { status: string | null }) {
  if (status === 'pending') {
    return (
      <div role="status" className="border border-marquee bg-card p-4 font-mono text-xs text-cream mb-6">
        <span className="text-marquee">Almost there.</span> We sent a confirmation email; click the link in it and you're in.
      </div>
    )
  }
  if (status === 'confirmed') {
    return (
      <div role="status" className="border border-marquee bg-card p-4 font-mono text-xs text-cream mb-6">
        <span className="text-marquee">You're in.</span> The next issue arrives Thursday morning.
      </div>
    )
  }
  return null
}

export function NewsletterPage() {
  const [params] = useSearchParams()
  return (
    <Page>
      <StatusNote status={params.get('status')} />
      <div className="font-mono text-[10px] uppercase tracking-widest text-marquee">Every Thursday morning</div>
      <h1 className="font-serif text-3xl font-bold text-cream mt-1">The {SITE.name} newsletter</h1>
      <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
        One email a week with the films worth leaving the house for: the 35mm and 70mm prints, the restorations,
        the museum and festival screenings, and the one-night-only shows at DC's repertory houses, each with its
        showtimes for the week ahead. AMC and Regal appear only for their re-releases and special events.
      </p>
      <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
        It is written from the same listings as this site, sent through Buttondown, and free.
      </p>
      <div className="mt-6 max-w-md">
        {NEWSLETTER_ENABLED ? (
          <>
            <SignupForm />
            <p className="font-mono text-xs text-muted mt-4">
              Past issues: <a href={NEWSLETTER_ARCHIVE_URL} target="_blank" rel="noreferrer" className="underline hover:text-marquee">{NEWSLETTER_ARCHIVE_URL.replace('https://', '')}</a>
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
