import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createSubscriber, handleSubscribe, BUTTONDOWN_SUBSCRIBERS } from './subscribe'

const json = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
let api: ReturnType<typeof vi.fn>
beforeEach(() => { api = vi.fn(async () => json(201, { email_address: 'me@example.com', type: 'unactivated' })); vi.stubGlobal('fetch', api) })
afterEach(() => vi.unstubAllGlobals())

describe('createSubscriber', () => {
  it('creates an unactivated subscriber through Buttondown with the visitor\'s IP and referrer', async () => {
    const out = await createSubscriber('KEY', ' Me@Example.com ', { ip: '203.0.113.9', referrer: 'https://damovies.org/newsletter' })
    expect(out).toEqual({ status: 'pending' })
    const [url, init] = api.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }]
    expect(url).toBe(BUTTONDOWN_SUBSCRIBERS)
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Token KEY')
    expect(init.headers['X-Buttondown-Collision-Behavior']).toBe('add')
    expect(init.headers).not.toHaveProperty('X-Buttondown-Bypass-Firewall')   // capped at 5/hour by Buttondown: useless for a public form
    expect(JSON.parse(init.body as string)).toEqual({ email_address: 'me@example.com', type: 'unactivated', ip_address: '203.0.113.9', referrer_url: 'https://damovies.org/newsletter' })
  })

  it('rejects a malformed address before calling Buttondown, and reports a missing key as unavailable', async () => {
    expect(await createSubscriber('KEY', 'nope')).toEqual({ status: 'invalid' })
    expect(await createSubscriber(undefined, 'me@example.com')).toEqual({ status: 'unavailable' })
    expect(api).not.toHaveBeenCalled()
  })

  it('maps Buttondown\'s answers', async () => {
    api.mockResolvedValueOnce(json(200, { type: 'regular' }))
    expect(await createSubscriber('KEY', 'me@example.com')).toEqual({ status: 'subscribed' })
    api.mockResolvedValueOnce(json(400, { code: 'email_already_exists', detail: 'already' }))
    expect(await createSubscriber('KEY', 'me@example.com')).toEqual({ status: 'subscribed' })
    api.mockResolvedValueOnce(json(400, { code: 'email_invalid', detail: 'Enter a valid email address.' }))
    expect(await createSubscriber('KEY', 'me@example.com')).toEqual({ status: 'invalid' })
    api.mockResolvedValueOnce(json(400, { code: 'subscriber_suppressed', detail: 'This address is blocked.' }))
    expect(await createSubscriber('KEY', 'me@example.com')).toEqual({ status: 'rejected', detail: 'This address is blocked.' })
    api.mockResolvedValueOnce(json(400, { code: 'rate_limited', detail: "You've hit the limit of 100 subscriber requests for today." }))
    expect(await createSubscriber('KEY', 'me@example.com')).toEqual({ status: 'unavailable' })
    api.mockResolvedValueOnce(json(401, { detail: 'bad key' }))
    expect(await createSubscriber('KEY', 'me@example.com')).toEqual({ status: 'unavailable' })
    api.mockRejectedValueOnce(new TypeError('down'))
    expect(await createSubscriber('KEY', 'me@example.com')).toEqual({ status: 'unavailable' })
  })
})

describe('handleSubscribe', () => {
  const env = { BUTTONDOWN_API_KEY: 'KEY' }
  const post = (body: BodyInit, headers: Record<string, string>) =>
    handleSubscribe(new Request('https://damovies.org/api/subscribe', { method: 'POST', body, headers: { 'cf-connecting-ip': '198.51.100.7', referer: 'https://damovies.org/', ...headers } }), env)

  it('answers the site\'s form in JSON', async () => {
    const res = await post(JSON.stringify({ email: 'me@example.com', website: '' }), { 'content-type': 'application/json', accept: 'application/json' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'pending', message: expect.stringContaining('confirmation email') })
    expect(JSON.parse((api.mock.calls[0] as [string, RequestInit])[1].body as string)).toMatchObject({ ip_address: '198.51.100.7', referrer_url: 'https://damovies.org/' })
  })

  it('redirects a plain form post back to the newsletter page', async () => {
    const body = new URLSearchParams({ email: 'me@example.com' })
    const res = await post(body, { 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html' })
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe('https://damovies.org/newsletter?status=pending')
  })

  it('answers 429 once an address has used its attempts for the minute', async () => {
    let calls = 0
    const limiter = { limit: async () => ({ success: ++calls <= 2 }) }
    const limited = (body: string) => handleSubscribe(new Request('https://damovies.org/api/subscribe', { method: 'POST', body, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.7' } }), { ...env, SUBSCRIBE_LIMITER: limiter })
    expect((await limited('{"email":"a@example.com"}')).status).toBe(200)
    expect((await limited('{"email":"b@example.com"}')).status).toBe(200)
    const third = await limited('{"email":"c@example.com"}')
    expect(third.status).toBe(429)
    expect(await third.json()).toMatchObject({ status: 'rate_limited' })
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('pretends to accept a bot that filled the honeypot, creating nothing', async () => {
    const res = await post(JSON.stringify({ email: 'bot@example.com', website: 'http://spam' }), { 'content-type': 'application/json' })
    expect(res.status).toBe(200)
    expect(api).not.toHaveBeenCalled()
  })

  it('returns 400 for a bad address, 503 without a key, 405 for GET', async () => {
    expect((await post(JSON.stringify({ email: 'nope' }), { 'content-type': 'application/json' })).status).toBe(400)
    expect((await handleSubscribe(new Request('https://damovies.org/api/subscribe', { method: 'POST', body: '{"email":"me@example.com"}', headers: { 'content-type': 'application/json' } }), {})).status).toBe(503)
    expect((await handleSubscribe(new Request('https://damovies.org/api/subscribe'), env)).status).toBe(405)
  })
})
