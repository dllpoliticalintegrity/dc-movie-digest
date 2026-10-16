import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NewsletterThanksPage } from './NewsletterThanksPage'

vi.mock('@/lib/site', () => ({ SITE: { name: 'Da MoVies', tagline: '', url: 'https://damovies.org' }, SUBSCRIBED_MESSAGE: 'dcmd:subscribed' }))

describe('NewsletterThanksPage', () => {
  it('is a bare page that tells its parent frame the signup happened', () => {
    const post = vi.fn()
    vi.spyOn(window, 'parent', 'get').mockReturnValue({ postMessage: post } as unknown as Window)
    render(<NewsletterThanksPage />)
    expect(screen.getByRole('status')).toHaveTextContent('We sent you a confirmation email.')
    expect(screen.getByText(/Back to Da MoVies/)).toHaveAttribute('target', '_top')
    expect(document.querySelector('header')).toBeNull()
    expect(post).toHaveBeenCalledWith('dcmd:subscribed', '*')
    expect(document.title).toBe('Check your inbox | Da MoVies')
  })
})
