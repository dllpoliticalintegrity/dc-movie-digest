import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Dialog } from '@/components/layout/Dialog'
import { NEWSLETTER_ENABLED } from '@/lib/site'
import { OPEN_EVENT, PROMPT_DELAY_MS, markDismissed, markSubscribed, shouldPrompt, visitElapsedMs } from '@/lib/newsletterPrompt'
import { SignupForm } from './SignupForm'

/**
 * The newsletter signup popup: 30 seconds into a visit (unless snoozed or
 * already signed up), or at once from the header's Sign Up button.
 * "No thanks" snoozes it for 60 days; a signup through the embedded form
 * (reported by the thank-you page inside it) retires it, and the popup stays
 * open until closed.
 */
export function NewsletterPrompt() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(false)
  const onNewsletterPage = pathname.startsWith('/newsletter')

  useEffect(() => {
    if (!NEWSLETTER_ENABLED) return
    const openNow = () => setOpen(true)
    window.addEventListener(OPEN_EVENT, openNow)
    return () => window.removeEventListener(OPEN_EVENT, openNow)
  }, [])

  useEffect(() => {
    if (!NEWSLETTER_ENABLED || onNewsletterPage || !shouldPrompt()) return
    const remaining = Math.max(0, PROMPT_DELAY_MS - visitElapsedMs())
    const t = window.setTimeout(() => { if (shouldPrompt()) setOpen(true) }, remaining)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- decide once per mount, not per navigation
  }, [])

  const dismiss = useCallback(() => { if (!done) markDismissed(); setOpen(false) }, [done])
  const subscribed = useCallback(() => { markSubscribed(); setDone(true) }, [])

  if (!open) return null
  return (
    <Dialog labelledBy="newsletter-prompt-title" onClose={dismiss} testId="newsletter-prompt">
      <div className="font-mono text-[10px] uppercase tracking-widest text-marquee max-sm:text-xs max-sm:normal-case max-sm:tracking-normal">Sunday and Thursday evenings</div>
      <h2 id="newsletter-prompt-title" className="font-serif text-2xl font-bold text-cream mt-1">The week's films, in your inbox</h2>
      <p className="font-serif text-sm text-cream/85 mt-2">
        Two short emails a week, the week ahead on Sunday and the weekend on Thursday: the re-releases, repertory screenings and special showings around DC. Free, no spam.
      </p>
      {done && <p role="status" className="font-mono text-xs text-marquee mt-2">Thanks! Check your inbox for the confirmation email.</p>}
      <div className="mt-4"><SignupForm compact onSubmitted={subscribed} /></div>
      <div className="mt-4 flex flex-wrap items-center gap-4 font-mono text-xs">
        <button onClick={dismiss} className="underline text-muted hover:text-cream max-sm:min-h-11 max-sm:text-sm">{done ? 'Close' : 'No thanks'}</button>
        <Link to="/newsletter" onClick={() => setOpen(false)} className="underline text-muted hover:text-cream ml-auto max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:text-sm">About the newsletter</Link>
      </div>
    </Dialog>
  )
}
