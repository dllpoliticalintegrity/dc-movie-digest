import { useId, useState } from 'react'
import { NEWSLETTER_ARCHIVE_URL, NEWSLETTER_ENABLED, NEWSLETTER_SUBSCRIBE_ACTION } from '@/lib/site'

/**
 * Buttondown's embeddable signup, styled like the site: a plain form POST to
 * Buttondown, which opens its "check your inbox" page in a new tab and sends
 * the confirmation email (double opt-in). No script from Buttondown is loaded.
 */
export function SignupForm({ compact = false, onSubmitted }: { compact?: boolean; onSubmitted?: () => void }) {
  const id = useId()
  const [email, setEmail] = useState('')
  if (!NEWSLETTER_ENABLED) return null
  return (
    <form
      action={NEWSLETTER_SUBSCRIBE_ACTION}
      method="post"
      target="_blank"
      rel="noopener"
      onSubmit={() => onSubmitted?.()}
      className="font-mono text-sm"
    >
      <label htmlFor={id} className="block text-[10px] uppercase tracking-widest text-muted mb-1">Email</label>
      <div className={`flex ${compact ? 'flex-col sm:flex-row' : 'flex-col sm:flex-row'} gap-2`}>
        <input
          id={id}
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={e => setEmail(e.target.value)}
          className="flex-1 bg-screen border border-line px-3 py-2 text-cream placeholder:text-muted/60 focus:border-marquee focus:outline-none"
        />
        <input type="hidden" name="embed" value="1" />
        <button type="submit" className="border border-marquee bg-marquee text-screen px-4 py-2 font-semibold hover:bg-cream hover:border-cream">
          Subscribe
        </button>
      </div>
      <p className="text-[10px] text-muted mt-2">
        Free. One email a week, unsubscribe any time. Delivered by{' '}
        <a href={NEWSLETTER_ARCHIVE_URL} target="_blank" rel="noreferrer" className="underline hover:text-marquee">Buttondown</a>.
      </p>
    </form>
  )
}
