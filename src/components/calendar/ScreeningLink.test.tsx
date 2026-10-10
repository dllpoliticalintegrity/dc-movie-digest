import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ScreeningLink } from './ScreeningLink'
import type { ScreeningRow } from '@/lib/supabase-types'

const s = { id: 'e1', title: 'Heat', start_at: '2026-10-17T23:30:00Z', theater: 'afi-silver' } as ScreeningRow

describe('ScreeningLink', () => {
  it('is a real link that a plain click turns into the detail callback', () => {
    const onOpen = vi.fn()
    render(<MemoryRouter><ScreeningLink s={s} onOpen={onOpen}>Heat</ScreeningLink></MemoryRouter>)
    const a = screen.getByRole('link', { name: 'Heat' })
    expect(a).toHaveAttribute('href', '/screening/e1')
    const click = fireEvent.click(a)
    expect(onOpen).toHaveBeenCalledWith(s)
    expect(click).toBe(false)   // default prevented: no navigation
  })

  it('lets a modified click (new tab) through to the browser', () => {
    const onOpen = vi.fn()
    render(<MemoryRouter><ScreeningLink s={s} onOpen={onOpen} label="Heat, 7:30pm">7:30pm</ScreeningLink></MemoryRouter>)
    fireEvent.click(screen.getByRole('link', { name: 'Heat, 7:30pm' }), { metaKey: true })
    expect(onOpen).not.toHaveBeenCalled()
  })
})
