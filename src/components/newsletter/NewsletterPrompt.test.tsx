import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NewsletterPrompt } from './NewsletterPrompt'
import { PROMPT_DELAY_MS, shouldPrompt, markDismissed, markSubscribed } from '@/lib/newsletterPrompt'

vi.mock('@/lib/site', () => ({
  SITE: { name: 'Da MoVies', tagline: '', url: 'https://damovies.org' },
  NEWSLETTER_USERNAME: 'damovies',
  NEWSLETTER_ENABLED: true,
  NEWSLETTER_SUBSCRIBE_ACTION: 'https://buttondown.com/api/emails/embed-subscribe/damovies',
  NEWSLETTER_ARCHIVE_URL: 'https://buttondown.com/damovies',
}))

function renderAt(path = '/') {
  const out = render(<MemoryRouter initialEntries={[path]}><NewsletterPrompt /></MemoryRouter>)
  act(() => { vi.advanceTimersByTime(0) })   // the "second page" case opens on a zero-delay timer
  return out
}

beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); vi.useFakeTimers() })
afterEach(() => vi.useRealTimers())

describe('NewsletterPrompt', () => {
  it('appears after the delay on a first page view, with a form that posts to Buttondown', () => {
    renderAt()
    expect(screen.queryByTestId('newsletter-prompt')).toBeNull()
    act(() => { vi.advanceTimersByTime(PROMPT_DELAY_MS) })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    const form = screen.getByRole('textbox', { name: 'Email' }).closest('form')!
    expect(form).toHaveAttribute('action', 'https://buttondown.com/api/emails/embed-subscribe/damovies')
    expect(form).toHaveAttribute('method', 'post')
    expect(form.querySelector('input[name=embed]')).toHaveAttribute('value', '1')
  })

  it('appears at once on the second page of a visit', () => {
    window.sessionStorage.setItem('dcmd.newsletter.views', '1')
    renderAt()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('"No thanks" snoozes it for 60 days and submitting the form retires it', () => {
    window.sessionStorage.setItem('dcmd.newsletter.views', '1')
    renderAt()
    fireEvent.click(screen.getByText('No thanks'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(shouldPrompt()).toBe(false)
    expect(shouldPrompt(new Date(Date.now() + 61 * 86_400_000))).toBe(true)

    window.localStorage.clear()
    window.sessionStorage.setItem('dcmd.newsletter.views', '1')
    renderAt()
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'me@example.com' } })
    fireEvent.submit(screen.getByRole('textbox', { name: 'Email' }).closest('form')!)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(shouldPrompt(new Date(Date.now() + 365 * 86_400_000))).toBe(false)
  })

  it('stays away on the newsletter page and once dismissed', () => {
    window.sessionStorage.setItem('dcmd.newsletter.views', '5')
    renderAt('/newsletter')
    expect(screen.queryByRole('dialog')).toBeNull()
    markDismissed()
    renderAt('/')
    expect(screen.queryByRole('dialog')).toBeNull()
    markSubscribed()
    expect(shouldPrompt()).toBe(false)
  })
})
