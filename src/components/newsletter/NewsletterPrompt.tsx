import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Dialog } from '@/components/layout/Dialog'
import { SUBSTACK_URL } from '@/lib/site'
import { PROMPT_DELAY_MS, countPageView, markDismissed, markSubscribed, shouldPrompt } from '@/lib/newsletterPrompt'
import { SubstackEmbed } from './SubstackEmbed'

/**
 * A one-time invitation to the weekly newsletter: after 20 seconds on a first
 * page, or at once on the second page of a visit. "No thanks" snoozes it for
 * 60 days; "I subscribed" retires it on this device.
 */
export function NewsletterPrompt() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const onNewsletterPage = pathname.startsWith('/newsletter')

  useEffect(() => {
    if (!SUBSTACK_URL || onNewsletterPage || !shouldPrompt()) return
    // at once on the second page of a visit, otherwise after a pause
    const delay = countPageView() >= 2 ? 0 : PROMPT_DELAY_MS
    const t = window.setTimeout(() => { if (shouldPrompt()) setOpen(true) }, delay)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- decide once per mount, not per navigation
  }, [])

  const dismiss = useCallback(() => { markDismissed(); setOpen(false) }, [])
  const subscribed = useCallback(() => { markSubscribed(); setOpen(false) }, [])

  if (!open) return null
  return (
    <Dialog labelledBy="newsletter-prompt-title" onClose={dismiss} testId="newsletter-prompt">
      <div className="font-mono text-[10px] uppercase tracking-widest text-marquee">Every Thursday</div>
      <h2 id="newsletter-prompt-title" className="font-serif text-2xl font-bold text-cream mt-1">The week's films, in your inbox</h2>
      <p className="font-serif text-sm text-cream/85 mt-2">
        One email a week: the prints, the restorations and the one-night-only screenings around DC, with showtimes. Free, no spam.
      </p>
      <div className="mt-4"><SubstackEmbed compact /></div>
      <div className="mt-4 flex flex-wrap items-center gap-4 font-mono text-xs">
        <button onClick={subscribed} className="border border-marquee text-marquee px-3 py-1 hover:bg-marquee hover:text-screen">I subscribed</button>
        <button onClick={dismiss} className="underline text-muted hover:text-cream">No thanks</button>
        <Link to="/newsletter" onClick={() => setOpen(false)} className="underline text-muted hover:text-cream ml-auto">About the newsletter</Link>
      </div>
    </Dialog>
  )
}
