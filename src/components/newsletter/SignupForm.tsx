import { useId, useState, type FormEvent } from 'react'
import { NEWSLETTER_ARCHIVE_URL, NEWSLETTER_ENABLED, NEWSLETTER_SUBSCRIBE_ACTION } from '@/lib/site'

type Reply = { status: 'pending' | 'subscribed' | 'invalid' | 'rejected' | 'rate_limited' | 'unavailable'; message: string }
type State = { kind: 'idle' } | { kind: 'sending' } | { kind: 'done'; reply: Reply } | { kind: 'failed'; message: string }

const NETWORK_FAILURE = 'Could not reach the signup service. Please try again.'

/**
 * The newsletter signup, styled like the site. It posts the address to the
 * site's own /api/subscribe (the Worker calls Buttondown's API, which sends
 * the confirmation email: double opt-in) and shows the answer in place.
 * Without JavaScript the same form posts and comes back to /newsletter.
 */
export function SignupForm({ compact = false, onSubmitted }: { compact?: boolean; onSubmitted?: () => void }) {
  const id = useId()
  const [email, setEmail] = useState('')
  const [state, setState] = useState<State>({ kind: 'idle' })
  if (!NEWSLETTER_ENABLED) return null

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const website = (new FormData(e.currentTarget).get('website') as string | null) ?? ''
    setState({ kind: 'sending' })
    try {
      const res = await fetch(NEWSLETTER_SUBSCRIBE_ACTION, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ email, website }),
      })
      const reply = (await res.json()) as Reply
      setState({ kind: 'done', reply })
      if (reply.status === 'pending' || reply.status === 'subscribed') onSubmitted?.()
    } catch {
      setState({ kind: 'failed', message: NETWORK_FAILURE })
    }
  }

  const ok = state.kind === 'done' && (state.reply.status === 'pending' || state.reply.status === 'subscribed')
  const note = state.kind === 'done' ? state.reply.message : state.kind === 'failed' ? state.message : null
  if (ok) {
    return (
      <div role="status" className="border border-marquee bg-card p-4 font-mono text-xs text-cream">
        <span className="text-marquee">{state.reply.status === 'pending' ? 'Check your inbox.' : 'Welcome back.'}</span> {note}
      </div>
    )
  }
  return (
    <form action={NEWSLETTER_SUBSCRIBE_ACTION} method="post" onSubmit={submit} className="font-mono text-sm" noValidate={false}>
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
          disabled={state.kind === 'sending'}
          className="flex-1 bg-screen border border-line px-3 py-2 text-cream placeholder:text-muted/60 focus:border-marquee focus:outline-none disabled:opacity-60"
        />
        {/* honeypot: people never see it, bots fill it */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" defaultValue="" />
        <button
          type="submit"
          disabled={state.kind === 'sending'}
          className="border border-marquee bg-marquee text-screen px-4 py-2 font-semibold hover:bg-cream hover:border-cream disabled:opacity-60"
        >
          {state.kind === 'sending' ? 'Sending…' : 'Subscribe'}
        </button>
      </div>
      {note && <p role="alert" className="text-xs text-reel mt-2">{note}</p>}
      <p className="text-[10px] text-muted mt-2">
        Free. One email a week, unsubscribe any time. Delivered by{' '}
        <a href={NEWSLETTER_ARCHIVE_URL} target="_blank" rel="noreferrer" className="underline hover:text-marquee">Buttondown</a>.
      </p>
    </form>
  )
}
