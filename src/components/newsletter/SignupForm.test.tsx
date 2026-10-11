import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { SignupForm } from './SignupForm'

vi.mock('@/lib/site', () => ({
  NEWSLETTER_ENABLED: true,
  NEWSLETTER_SUBSCRIBE_ACTION: '/api/subscribe',
  NEWSLETTER_ARCHIVE_URL: 'https://buttondown.com/damovies',
}))

const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
afterEach(() => vi.unstubAllGlobals())

function submit(email: string) {
  fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: email } })
  fireEvent.submit(screen.getByRole('textbox', { name: 'Email' }).closest('form')!)
}

describe('SignupForm', () => {
  it('posts the address as JSON and shows the pending note in place of the form', async () => {
    const post = vi.fn(async () => reply(200, { status: 'pending', message: 'Almost there: we sent a confirmation email.' }))
    vi.stubGlobal('fetch', post)
    const onSubmitted = vi.fn()
    render(<SignupForm onSubmitted={onSubmitted} />)
    submit('me@example.com')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Check your inbox. Almost there: we sent a confirmation email.'))
    expect(post).toHaveBeenCalledWith('/api/subscribe', expect.objectContaining({
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ email: 'me@example.com', website: '' }),
    }))
    expect(onSubmitted).toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('shows a rejection under the form and keeps it open', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(400, { status: 'rejected', message: "That address can't be subscribed." })))
    const onSubmitted = vi.fn()
    render(<SignupForm onSubmitted={onSubmitted} />)
    submit('blocked@example.com')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("That address can't be subscribed."))
    expect(screen.getByRole('textbox', { name: 'Email' })).toBeInTheDocument()
    expect(onSubmitted).not.toHaveBeenCalled()
  })

  it('reports a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    render(<SignupForm />)
    submit('me@example.com')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not reach the signup service'))
  })
})
