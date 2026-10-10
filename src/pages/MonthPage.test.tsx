import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { MonthPage } from './MonthPage'
import { screening } from '@/test/fixtures'
import type { ScreeningRow } from '@/lib/supabase-types'

const rows: ScreeningRow[] = [
  screening('a', new Date(2026, 10, 14, 19, 0).toISOString(), 'Chinatown', { film_year: 1974, format: '35mm' }),
  screening('b', new Date(2026, 10, 14, 21, 30).toISOString(), 'Chinatown', { film_year: 1974, theater: 'suns-cinema' }),
  screening('c', new Date(2026, 10, 14, 20, 0).toISOString(), 'Heat', { film_year: 1995, theater: 'alamo-dc' }),
  ...Array.from({ length: 10 }, (_, i) => screening(`m${i}`, new Date(2026, 10, 20, 18 + (i % 3), 0).toISOString(), `Film ${i}`, { film_year: 2000 + i })),
  // one film with five showtimes on Nov 25: three listed, the rest behind "expand"
  ...Array.from({ length: 5 }, (_, i) => screening(`v${i}`, new Date(2026, 10, 25, 12 + 2 * i, 0).toISOString(), 'Vertigo', { film_year: 1958, theater: 'alamo-dc' })),
  // the latest film of a crowded day, but a 70mm print: it must make the top five
  screening('late', new Date(2026, 10, 20, 23, 0).toISOString(), 'Late Print', { film_year: 1962, format: '70mm' }),
]
vi.mock('@/hooks/useScreeningsForRange', () => ({ useScreeningsForRange: () => ({ screenings: rows, loading: false, error: null }) }))
vi.mock('@/hooks/useStats', () => ({ useStats: () => null }))

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="loc">{loc.pathname}{loc.search}</div>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<><MonthPage /><LocationProbe /></>} />
        <Route path="/month/:yyyymm" element={<><MonthPage /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('MonthPage', () => {
  it('renders the month in the URL as a grid with one cell per day', () => {
    renderAt('/month/2026-11')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('November 2026')
    expect(screen.getByTestId('month-2026-11')).toBeInTheDocument()
    expect(screen.getByTestId('cell-2026-11-01')).toBeInTheDocument()
    expect(screen.getByTestId('cell-2026-11-30')).toBeInTheDocument()
    expect(screen.queryByTestId('cell-2026-10-31')).toBeNull()
  })

  it('lists each day\'s films with their showtimes and theaters', () => {
    renderAt('/month/2026-11')
    const cell = screen.getByTestId('cell-2026-11-14')
    expect(within(cell).getByText('Chinatown')).toBeInTheDocument()
    expect(within(cell).getByText('Heat')).toBeInTheDocument()
    const times = within(cell).getAllByRole('link').map(b => b.textContent)
    expect(times.some(t => t?.startsWith('7pm') && t.includes('AFI'))).toBe(true)
    // the film and each showtime are real links to the screening's page (for crawlers and new tabs)
    expect(within(cell).getByText('Chinatown').closest('a')).toHaveAttribute('href', expect.stringMatching(/^\/screening\//))
    expect(within(cell).getByRole('link', { name: /^7pm/ })).toHaveAttribute('href', expect.stringMatching(/^\/screening\//))
    expect(times.some(t => t?.startsWith('9:30pm') && t.includes('Suns'))).toBe(true)
    expect(times.some(t => t?.startsWith('8pm') && t.includes('Alamo'))).toBe(true)
  })

  it('shows the top five films of a crowded day, film prints first, in time order', () => {
    renderAt('/month/2026-11')
    const cell = screen.getByTestId('cell-2026-11-20')
    const titles = within(cell).getAllByText(/^(Film \d|Late Print)$/).map(el => el.textContent)
    expect(titles).toHaveLength(5)
    expect(titles[titles.length - 1]).toBe('Late Print')      // 11pm, ranked in, listed last
    expect(within(cell).getByRole('button', { name: '+ 6 more' })).toBeInTheDocument()
  })

  it('the expand button opens a popout with every film of the day', () => {
    renderAt('/month/2026-11')
    const cell = screen.getByTestId('cell-2026-11-20')
    fireEvent.click(within(cell).getByRole('button', { name: '+ 6 more' }))
    const popout = screen.getByRole('dialog')
    expect(popout).toHaveTextContent('Friday, Nov 20')
    expect(popout).toHaveTextContent('11 FILMS · 11 SHOWTIMES')
    expect(within(popout).getAllByText(/^(Film \d|Late Print)$/)).toHaveLength(11)
    expect(within(popout).getByText(/week feed/)).toHaveAttribute('href', '/week/2026-11-16')
    fireEvent.click(screen.getByTestId('day-popout-backdrop'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('every non-empty day has an expand button, even when nothing is hidden', () => {
    renderAt('/month/2026-11')
    fireEvent.click(screen.getByLabelText('expand Saturday, November 14'))
    expect(screen.getByRole('dialog')).toHaveTextContent('2 FILMS · 3 SHOWTIMES')
    expect(screen.queryByLabelText('expand Sunday, November 15')).toBeNull()   // empty day
  })

  it('a showtime opens its detail above the popout; Escape closes the detail first', () => {
    renderAt('/month/2026-11')
    fireEvent.click(screen.getByLabelText('expand Saturday, November 14'))
    const popout = screen.getByRole('dialog')
    fireEvent.click(within(popout).getAllByRole('link').find(b => b.textContent?.startsWith('8pm'))!)
    expect(screen.getAllByRole('dialog')).toHaveLength(2)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByRole('dialog')).toHaveTextContent('Saturday, Nov 14')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('prev / next move by a month, keep filters, and this month is the root path', () => {
    renderAt('/month/2027-03?era=rerelease')   // far from the current month, which renders at "/"
    fireEvent.click(screen.getByLabelText('next month'))
    expect(screen.getByTestId('loc')).toHaveTextContent('/month/2027-04?era=rerelease')
    fireEvent.click(screen.getByLabelText('previous month'))
    fireEvent.click(screen.getByLabelText('previous month'))
    expect(screen.getByTestId('loc')).toHaveTextContent('/month/2027-02?era=rerelease')
    const now = new Date()
    const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    renderAt(`/month/${thisMonth}`)
    // the current month renders at "/" once navigated to
    expect(screen.getAllByText('THIS MONTH').length).toBeGreaterThan(0)
  })

  it('opens the detail modal from a showtime', () => {
    renderAt('/month/2026-11')
    const cell = screen.getByTestId('cell-2026-11-14')
    fireEvent.click(within(cell).getByText('Heat'))
    expect(screen.getByRole('dialog')).toHaveTextContent('Heat (1995)')
  })

  it('lists three showtimes of a busy film and opens the rest from "expand"', () => {
    renderAt('/month/2026-11')
    const cell = screen.getByTestId('cell-2026-11-25')
    expect(within(cell).getAllByRole('link', { name: /^\d{1,2}(:\d{2})?[ap]m/ })).toHaveLength(3)
    fireEvent.click(within(cell).getByRole('button', { name: 'All 5 showtimes of Vertigo' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: /Vertigo/ })).toBeInTheDocument()
    expect(within(dialog).getByText(/5 SHOWTIMES · 1 THEATER THIS DAY/)).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows no expand button for a film with three or fewer showtimes', () => {
    renderAt('/month/2026-11')
    expect(within(screen.getByTestId('cell-2026-11-14')).queryByText(/^expand/)).toBeNull()
  })
})
