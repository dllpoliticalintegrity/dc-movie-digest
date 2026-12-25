import { useEffect } from 'react'
import { NEWSLETTER_ARCHIVE_URL, NEWSLETTER_EMBED_URL, NEWSLETTER_ENABLED, SITE_ORIGIN, SUBSCRIBED_MESSAGE } from '@/lib/site'

/**
 * The newsletter signup: Buttondown's own embeddable form in a frame. It
 * carries Buttondown's spam check (a Cloudflare Turnstile step after
 * submitting) and sends the confirmation email (double opt-in). Buttondown
 * then returns, inside the frame, to this site's compact /newsletter/thanks
 * page, which posts a message up to us so `onSubmitted` can fire.
 *
 * (The site's own form with Buttondown's API behind it was dropped: the API
 * allows 100 subscriber creations a day, and the hosted form has no cap.)
 */
export function SignupForm({ compact = false, onSubmitted }: { compact?: boolean; onSubmitted?: () => void }) {
  useEffect(() => {
    if (!onSubmitted) return
    const onMessage = (e: MessageEvent) => {
      if (e.origin === SITE_ORIGIN || e.origin === window.location.origin) {
        if (e.data === SUBSCRIBED_MESSAGE) onSubmitted()
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [onSubmitted])
  if (!NEWSLETTER_ENABLED) return null
  return (
    <div className="font-mono text-sm">
      <iframe
        src={NEWSLETTER_EMBED_URL}
        title="Newsletter signup"
        className={`block w-full border-0 bg-transparent ${compact ? 'h-[300px]' : 'h-[320px]'}`}
        // the signup page, then Buttondown's verification step, then our thank-you page all render in here
        scrolling="auto"
        loading="lazy"
      />
      <p className="text-[10px] text-muted mt-2 max-sm:text-xs max-sm:leading-relaxed">
        Free. Two emails a week, unsubscribe any time. Delivered by{' '}
        <a href={NEWSLETTER_ARCHIVE_URL} target="_blank" rel="noreferrer" className="underline hover:text-marquee">Buttondown</a>.
        After you subscribe, Buttondown asks you to tick a box to prove you are human, then emails you a confirmation link.
      </p>
    </div>
  )
}
