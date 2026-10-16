import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NewsletterPrompt } from './NewsletterPrompt'
import { PROMPT_DELAY_MS, openNewsletterPrompt, shouldPrompt, markDismissed, markSubscribed } from '@/lib/newsletterPrompt'

vi.mock('@/lib/site', () => ({
  SITE: { name: 'Da MoVies', tagline: '', url: 'https://damovies.org' },
  NEWSLETTER_USERNAME: 'damovies',
  NEWSLETTER_ENABLED: true,
  NEWSLETTER_EMBED_URL: 'https://buttondown.com/damovies?as_embed=true',
  SITE_ORIGIN: 'https://damovies.org',
  SUBSCRIBED_MESSAGE: 'dcmd:subscribed',
  NEWSLETTER_ARCHIVE_URL: 'https://buttondown.com/damovies',
}))

function renderAt(path = '/') {
  return render(<MemoryRouter initialEntries={[path]}><NewsletterPrompt /></MemoryRouter>)
}

beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); vi.useFakeTimers() })
afterEach(() => vi.useRealTimers())

describe('NewsletterPrompt', () => {
  it('appears 30 seconds into the visit, framing Buttondown\'s signup form', () => {
    renderAt()
    act(() => { vi.advanceTimersByTime(PROMPT_DELAY_MS - 1000) })
    expect(screen.queryByTestId('newsletter-prompt')).toBeNull()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByTitle('Newsletter signup')).toHaveAttribute('src', 'https://buttondown.com/damovies?as_embed=true')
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

  it('"No thanks" snoozes it for 60 days; a signup inside the frame retires it, and "Close" keeps that', () => {
    renderAt()
    act(() => { vi.advanceTimersByTime(PROMPT_DELAY_MS) })
    fireEvent.click(screen.getByText('No thanks'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(shouldPrompt()).toBe(false)
    expect(shouldPrompt(new Date(Date.now() + 61 * 86_400_000))).toBe(true)

    window.localStorage.clear()
    act(() => { openNewsletterPrompt() })
    act(() => { window.dispatchEvent(new MessageEvent('message', { data: 'dcmd:subscribed', origin: 'https://damovies.org' })) })
    expect(screen.getByRole('status')).toHaveTextContent('Check your inbox')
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
