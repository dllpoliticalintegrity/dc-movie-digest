import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NewsletterPrompt } from './NewsletterPrompt'
import { PROMPT_DELAY_MS, shouldPrompt, markDismissed, markSubscribed } from '@/lib/newsletterPrompt'

vi.mock('@/lib/site', () => ({
  SITE: { name: 'Da MoVies', tagline: '', url: 'https://damovies.org', substack_url: 'https://damovies.substack.com' },
  SUBSTACK_URL: 'https://damovies.substack.com',
  substackEmbedUrl: () => 'https://damovies.substack.com/embed',
}))

function renderAt(path = '/') {
  const out = render(<MemoryRouter initialEntries={[path]}><NewsletterPrompt /></MemoryRouter>)
  act(() => { vi.advanceTimersByTime(0) })   // the "second page" case opens on a zero-delay timer
  return out
}

beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); vi.useFakeTimers() })
afterEach(() => vi.useRealTimers())

describe('NewsletterPrompt', () => {
  it('appears after the delay on a first page view, with the Substack form', () => {
    renderAt()
    expect(screen.queryByTestId('newsletter-prompt')).toBeNull()
    act(() => { vi.advanceTimersByTime(PROMPT_DELAY_MS) })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByTitle('Subscribe to the newsletter')).toHaveAttribute('src', 'https://damovies.substack.com/embed')
  })

  it('appears at once on the second page of a visit', () => {
    window.sessionStorage.setItem('dcmd.newsletter.views', '1')
    renderAt()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('"No thanks" snoozes it for 60 days and "I subscribed" retires it', () => {
    window.sessionStorage.setItem('dcmd.newsletter.views', '1')
    renderAt()
    fireEvent.click(screen.getByText('No thanks'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(shouldPrompt()).toBe(false)
    expect(shouldPrompt(new Date(Date.now() + 61 * 86_400_000))).toBe(true)

    window.localStorage.clear()
    window.sessionStorage.setItem('dcmd.newsletter.views', '1')
    renderAt()
    fireEvent.click(screen.getByText('I subscribed'))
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
