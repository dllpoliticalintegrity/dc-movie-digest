import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { TikTokCallbackPage } from './TikTokCallbackPage'

vi.mock('@/components/layout/Page', () => ({ Page: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))

const at = (search: string) => render(<MemoryRouter initialEntries={[`/tiktok/callback${search}`]}><TikTokCallbackPage /></MemoryRouter>)

describe('TikTokCallbackPage', () => {
  it('shows the code TikTok passed, ready to copy', async () => {
    const user = userEvent.setup()   // installs the test clipboard
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    at('?code=abc*123%21&scopes=user.info.basic%2Cvideo.upload&state=x')
    expect(screen.getByText('abc*123!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Copy code' }))
    expect(writeText).toHaveBeenCalledWith('abc*123!')
  })

  it('shows TikTok\'s error', () => {
    at('?error=access_denied&error_description=The+user+denied')
    expect(screen.getByRole('alert')).toHaveTextContent('The user denied')
  })

  it('explains itself when opened without a code', () => {
    at('')
    expect(screen.getByRole('status')).toHaveTextContent('No code here')
  })
})
