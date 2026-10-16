import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NewsletterPage } from './NewsletterPage'

vi.mock('@/lib/site', () => ({
  SITE: { name: 'Da MoVies', tagline: '', url: 'https://damovies.org' },
  NEWSLETTER_USERNAME: 'damovies',
  NEWSLETTER_ENABLED: true,
  NEWSLETTER_EMBED_URL: 'https://buttondown.com/damovies?as_embed=true',
  SITE_ORIGIN: 'https://damovies.org',
  SUBSCRIBED_MESSAGE: 'dcmd:subscribed',
  NEWSLETTER_ARCHIVE_URL: 'https://buttondown.com/damovies',
}))
vi.mock('@/hooks/useStats', () => ({ useStats: () => null }))

describe('NewsletterPage', () => {
  it('shows the signup form and the archive link', () => {
    render(<MemoryRouter initialEntries={['/newsletter']}><NewsletterPage /></MemoryRouter>)
    expect(screen.getByTitle('Newsletter signup')).toHaveAttribute('src', 'https://buttondown.com/damovies?as_embed=true')
    expect(screen.getByText('buttondown.com/damovies')).toHaveAttribute('href', 'https://buttondown.com/damovies')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('acknowledges the Buttondown redirects', () => {
    render(<MemoryRouter initialEntries={['/newsletter?status=pending']}><NewsletterPage /></MemoryRouter>)
    expect(screen.getByRole('status')).toHaveTextContent('Almost there')
  })

  it('welcomes a confirmed subscriber', () => {
    render(<MemoryRouter initialEntries={['/newsletter?status=confirmed']}><NewsletterPage /></MemoryRouter>)
    expect(screen.getByRole('status')).toHaveTextContent("You're in")
  })
})
