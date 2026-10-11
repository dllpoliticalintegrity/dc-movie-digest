import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NewsletterPrompt } from './NewsletterPrompt'
import { PROMPT_DELAY_MS, openNewsletterPrompt, shouldPrompt, markDismissed, markSubscribed } from '@/lib/newsletterPrompt'

vi.mock('@/lib/site', () => ({
  SITE: { name: 'Da MoVies', tagline: '', url: 'https://damovies.org' },
  NEWSLETTER_USERNAME: 'damovies',
  NEWSLETTER_ENABLED: true,
  NEWSLETTER_SUBSCRIBE_ACTION: '/api/subscribe',
  NEWSLETTER_ARCHIVE_URL: 'https://buttondown.com/damovies',
}))

function renderAt(path = '/') {
  return render(<MemoryRouter initialEntries={[path]}><NewsletterPrompt /></MemoryRouter>)
}

const reply = (status: string, message: string) => new Response(JSON.stringify({ status, message }), { headers: { 'content-type': 'application/json' } })

beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('NewsletterPrompt', () => {
  it('appears 30 seconds into the visit, with a form that posts to the site\'s signup endpoint', () => {
    renderAt()
    act(() => { vi.advanceTimersByTime(PROMPT_DELAY_MS - 1000) })
    expect(screen.queryByTestId('newsletter-prompt')).toBeNull()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    const form = screen.getByRole('textbox', { name: 'Email' }).closest('form')!
    expect(form).toHaveAttribute('action', '/api/subscribe')
    expect(form).toHaveAttribute('method', 'post')
    expect(form.querySelector('input[name=website]')).toBeInTheDocument()   // honeypot
  })

  it('counts the 30 seconds from the first page, across navigation', () => {
    const first = renderAt('/about')
    act(() => { vi.advanceTimersByTime(20_000) })
    first.unmount()
    renderAt('/week')                                     // a second page, 20 s in
    act(() => { vi.advanceTimersByTime(9_000) })
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => { vi.advanceTimersByTime(1_000) })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('opens at once from the Sign Up button, even when snoozed', () => {
    markDismissed()
    renderAt()
    act(() => { openNewsletterPrompt() })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('"No thanks" snoozes it for 60 days; a successful signup says so, retires the prompt, and "Close" keeps that', async () => {
    renderAt()
    act(() => { vi.advanceTimersByTime(PROMPT_DELAY_MS) })
    fireEvent.click(screen.getByText('No thanks'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(shouldPrompt()).toBe(false)
    expect(shouldPrompt(new Date(Date.now() + 61 * 86_400_000))).toBe(true)

    window.localStorage.clear()
    vi.useRealTimers()
    const post = vi.fn(async () => reply('pending', 'Almost there: we sent a confirmation email.'))
    vi.stubGlobal('fetch', post)
    act(() => { openNewsletterPrompt() })
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'me@example.com' } })
    fireEvent.submit(screen.getByRole('textbox', { name: 'Email' }).closest('form')!)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Check your inbox'))
    expect(post).toHaveBeenCalledWith('/api/subscribe', expect.objectContaining({ method: 'POST', body: JSON.stringify({ email: 'me@example.com', website: '' }) }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()   // stays open to show the note
    expect(shouldPrompt(new Date(Date.now() + 365 * 86_400_000))).toBe(false)
    fireEvent.click(screen.getByText('Close'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(shouldPrompt(new Date(Date.now() + 365 * 86_400_000))).toBe(false)
  })

  it('does not run the timer on the newsletter page or once dismissed', () => {
    renderAt('/newsletter')
    act(() => { vi.advanceTimersByTime(PROMPT_DELAY_MS * 2) })
    expect(screen.queryByRole('dialog')).toBeNull()
    markDismissed()
    renderAt('/')
    act(() => { vi.advanceTimersByTime(PROMPT_DELAY_MS * 2) })
    expect(screen.queryByRole('dialog')).toBeNull()
    markSubscribed()
    expect(shouldPrompt()).toBe(false)
  })
})
