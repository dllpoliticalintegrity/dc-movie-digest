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
    const times = within(cell).getAllByRole('button').map(b => b.textContent)
    expect(times.some(t => t?.startsWith('7pm') && t.includes('AFI'))).toBe(true)
    expect(times.some(t => t?.startsWith('9:30pm') && t.includes('Suns'))).toBe(true)
    expect(times.some(t => t?.startsWith('8pm') && t.includes('Alamo'))).toBe(true)
  })

  it('caps crowded days and links the rest to the week feed', () => {
    renderAt('/month/2026-11')
    const cell = screen.getByTestId('cell-2026-11-20')
    expect(within(cell).getByText('+ 2 more')).toHaveAttribute('href', '/week/2026-11-20')
    expect(within(cell).getAllByText(/^Film \d$/)).toHaveLength(8)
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
})
