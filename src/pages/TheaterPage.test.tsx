import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { TheaterPage } from './TheaterPage'
import { dc, screening } from '@/test/fixtures'
import { THEATERS } from '@/lib/theaters'
import type { ScreeningRow } from '@/lib/supabase-types'

let rows: ScreeningRow[] = []
vi.mock('@/hooks/useScreenings', () => ({ useScreenings: () => ({ screenings: rows, loading: false, error: null }) }))

const show = (slug: string) => render(<MemoryRouter initialEntries={[`/theaters/${slug}`]}><Routes><Route path="/theaters/:slug" element={<TheaterPage />} /></Routes></MemoryRouter>)

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(dc(2026, 10, 1, 12)); rows = [] })
afterEach(() => vi.useRealTimers())

describe('TheaterPage', () => {
  it('hangs a poster for each film, linked to its page, over the showtimes', () => {
    rows = [
      screening('a', dc(2026, 10, 2, 19).toISOString(), 'Chinatown', { film_year: 1974 }),
      screening('b', dc(2026, 10, 4, 19).toISOString(), 'Chinatown', { film_year: 1974 }),
    ]
    show('afi-silver')
    expect(screen.getByText('1 film · 2 showtimes')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Chinatown/ })[0]).toHaveAttribute('href', '/films/chinatown-1974')
    expect(screen.getByText('Mon, Nov 2 to Nov 4')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Nearby theaters' })).toBeInTheDocument()
  })

  it('has something to say about every theater, listings or not', () => {
    for (const t of THEATERS) {
      const { unmount } = show(t.slug)
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.name)
      expect(screen.getByText(t.notes ?? new RegExp(`${t.name} is a first-run`)), t.slug).toBeInTheDocument()
      expect(screen.getByText("Check the theater's own site →")).toHaveAttribute('href', t.url)
      unmount()
    }
  })
})
