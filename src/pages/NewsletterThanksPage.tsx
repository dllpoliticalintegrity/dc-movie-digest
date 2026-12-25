import { useEffect } from 'react'
import { SITE, SUBSCRIBED_MESSAGE } from '@/lib/site'

/**
 * Where Buttondown sends people right after they sign up through the embedded
 * form (newsletter setting `subscription_redirect_url`). It renders inside
 * the signup frame, so it is bare: no header, no footer. It also tells the
 * page around the frame that the signup happened.
 */
export function NewsletterThanksPage() {
  useEffect(() => {
    document.title = `Check your inbox | ${SITE.name}`
    if (window.parent !== window) window.parent.postMessage(SUBSCRIBED_MESSAGE, '*')
  }, [])
  return (
    <main className="min-h-screen bg-screen flex items-center justify-center p-6">
      <div role="status" className="max-w-md border border-marquee bg-card p-5 font-mono text-sm text-cream">
        <div className="text-[10px] uppercase tracking-widest text-marquee">Almost there</div>
        <p className="font-serif text-lg mt-1">We sent you a confirmation email.</p>
        <p className="text-xs text-muted mt-2">Click the link in it and you're in. The next issue arrives Sunday or Thursday evening, whichever comes first.</p>
        <a href="/" target="_top" className="inline-block mt-4 text-xs underline text-marquee hover:text-cream">Back to {SITE.name} →</a>
      </div>
    </main>
  )
}
