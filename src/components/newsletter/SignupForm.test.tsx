import { describe, it, expect, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { SignupForm } from './SignupForm'

vi.mock('@/lib/site', () => ({
  NEWSLETTER_ENABLED: true,
  NEWSLETTER_EMBED_URL: 'https://buttondown.com/damovies?as_embed=true',
  NEWSLETTER_ARCHIVE_URL: 'https://buttondown.com/damovies',
  SITE_ORIGIN: 'https://damovies.org',
  SUBSCRIBED_MESSAGE: 'dcmd:subscribed',
}))

describe('SignupForm', () => {
  it('frames Buttondown\'s embeddable form', () => {
    render(<SignupForm />)
    const frame = screen.getByTitle('Newsletter signup')
    expect(frame.tagName).toBe('IFRAME')
    expect(frame).toHaveAttribute('src', 'https://buttondown.com/damovies?as_embed=true')
    expect(screen.getByText('Buttondown')).toHaveAttribute('href', 'https://buttondown.com/damovies')
  })

  it('reports a signup when the thank-you page inside the frame says so, and ignores other origins', () => {
    const onSubmitted = vi.fn()
    render(<SignupForm onSubmitted={onSubmitted} />)
    act(() => { window.dispatchEvent(new MessageEvent('message', { data: 'dcmd:subscribed', origin: 'https://evil.example' })) })
    expect(onSubmitted).not.toHaveBeenCalled()
    act(() => { window.dispatchEvent(new MessageEvent('message', { data: 'dcmd:subscribed', origin: 'https://damovies.org' })) })
    expect(onSubmitted).toHaveBeenCalledTimes(1)
  })
})
