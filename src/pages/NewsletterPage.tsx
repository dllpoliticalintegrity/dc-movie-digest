import { useSearchParams } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { SignupForm } from '@/components/newsletter/SignupForm'
import { NEWSLETTER_ARCHIVE_URL, NEWSLETTER_ENABLED, SITE } from '@/lib/site'
import { chainList } from '@/lib/theaters'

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
        <span className="text-marquee">You're in.</span> The next issue arrives Thursday evening.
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
      <div className="font-mono text-[10px] uppercase tracking-widest text-marquee max-sm:text-xs max-sm:normal-case max-sm:tracking-normal">Every Thursday evening</div>
      <h1 className="font-serif text-3xl font-bold text-cream max-sm:font-display max-sm:font-normal max-sm:leading-tight max-sm:tracking-wide mt-1">The {SITE.name} newsletter</h1>
      <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
        One short email a week: the re-releases, repertory screenings and special showings around DC, day by day,
        from this weekend through the week after. {chainList()} appear only for their re-releases and events.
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
