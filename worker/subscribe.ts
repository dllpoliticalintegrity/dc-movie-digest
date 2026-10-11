/**
 * POST /api/subscribe: the site's own signup endpoint. Buttondown's embeddable
 * form now answers with a Cloudflare Turnstile page instead of subscribing, so
 * the Worker creates the subscriber through Buttondown's API with the key held
 * as a Worker secret. Buttondown still double opts in (the subscriber is
 * "unactivated" until they click the confirmation email) and runs its own
 * spam firewall on the visitor's IP, which is passed along.
 */
export const BUTTONDOWN_SUBSCRIBERS = 'https://api.buttondown.com/v1/subscribers'

export type SubscribeOutcome =
  | { status: 'pending' }        // created, confirmation email on its way
  | { status: 'subscribed' }     // already a confirmed subscriber
  | { status: 'invalid' }        // not an email address
  | { status: 'rejected'; detail: string }   // Buttondown said no (suppressed, blocked, firewall)
  | { status: 'unavailable' }    // no API key, or Buttondown unreachable

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export async function createSubscriber(
  apiKey: string | undefined,
  email: string,
  opts: { ip?: string | null; referrer?: string | null; fetcher?: typeof fetch } = {},
): Promise<SubscribeOutcome> {
  const address = email.trim().toLowerCase()
  if (!EMAIL_RE.test(address) || address.length > 254) return { status: 'invalid' }
  if (!apiKey) return { status: 'unavailable' }
  const doFetch = opts.fetcher ?? fetch
  const body: Record<string, unknown> = { email_address: address, type: 'unactivated' }
  if (opts.ip) body.ip_address = opts.ip
  if (opts.referrer) body.referrer_url = opts.referrer
  let res: Response
  try {
    res = await doFetch(BUTTONDOWN_SUBSCRIBERS, {
      method: 'POST',
      headers: {
        Authorization: `Token ${apiKey}`,
        'Content-Type': 'application/json',
        // an address we already know: merge rather than fail (an unsubscribed or pending reader gets a fresh confirmation email)
        'X-Buttondown-Collision-Behavior': 'add',
      },
      body: JSON.stringify(body),
    })
  } catch {
    return { status: 'unavailable' }
  }
  if (res.status === 401 || res.status === 403 || res.status >= 500) return { status: 'unavailable' }
  let data: { type?: string; code?: string; detail?: string } = {}
  try { data = await res.json() } catch { /* no body */ }
  if (res.ok) return data.type === 'regular' || data.type === 'premium' ? { status: 'subscribed' } : { status: 'pending' }
  const code = data.code ?? ''
  if (/invalid/i.test(code) || /email/i.test(code) && /valid/i.test(data.detail ?? '')) return { status: 'invalid' }
  if (/already|exists|duplicate/i.test(code)) return { status: 'subscribed' }
  return { status: 'rejected', detail: data.detail || code || `Buttondown answered ${res.status}` }
}

/** Read the address (and honeypot) from a JSON or form-encoded body. */
export async function readSubmission(request: Request): Promise<{ email: string; honeypot: string }> {
  const type = request.headers.get('content-type') ?? ''
  try {
    if (type.includes('application/json')) {
      const j = (await request.json()) as Record<string, unknown>
      return { email: String(j.email ?? ''), honeypot: String(j.website ?? '') }
    }
    const f = await request.formData()
    return { email: String(f.get('email') ?? ''), honeypot: String(f.get('website') ?? '') }
  } catch {
    return { email: '', honeypot: '' }
  }
}

const MESSAGES: Record<SubscribeOutcome['status'], string> = {
  pending: 'Almost there: we sent a confirmation email. Click the link in it and you\'re in.',
  subscribed: 'You\'re already on the list.',
  invalid: 'That doesn\'t look like an email address.',
  rejected: 'That address can\'t be subscribed.',
  unavailable: 'Signups are briefly unavailable. Please try again in a few minutes.',
}

const HTTP: Record<SubscribeOutcome['status'], number> = { pending: 200, subscribed: 200, invalid: 400, rejected: 400, unavailable: 503 }

/** The /api/subscribe handler: JSON for the site's form, a redirect back to /newsletter for a plain form post. */
export async function handleSubscribe(request: Request, env: { BUTTONDOWN_API_KEY?: string }): Promise<Response> {
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { allow: 'POST' } })
  const { email, honeypot } = await readSubmission(request)
  // bots fill the hidden field; tell them it worked and create nothing
  const outcome: SubscribeOutcome = honeypot
    ? { status: 'pending' }
    : await createSubscriber(env.BUTTONDOWN_API_KEY, email, {
      ip: request.headers.get('cf-connecting-ip'),
      referrer: request.headers.get('referer'),
    })
  const wantsHtml = !(request.headers.get('accept') ?? '').includes('application/json')
    && !(request.headers.get('content-type') ?? '').includes('application/json')
  if (wantsHtml) {
    const back = new URL('/newsletter', request.url)
    back.searchParams.set('status', outcome.status === 'pending' ? 'pending' : outcome.status === 'subscribed' ? 'confirmed' : 'error')
    return Response.redirect(back.toString(), 303)
  }
  return new Response(JSON.stringify({ ...outcome, message: MESSAGES[outcome.status] }), {
    status: HTTP[outcome.status],
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}
