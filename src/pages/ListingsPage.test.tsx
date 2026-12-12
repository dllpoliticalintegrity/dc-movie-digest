import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { ListingsPage } from './ListingsPage'
import { dc } from '@/test/fixtures'

vi.mock('@/hooks/useScreenings', () => ({
  useScreeningsForWeek: () => ({ screenings: [], loading: false, error: null }),
}))
vi.mock('@/hooks/useStats', () => ({ useStats: () => ({ upcoming: 12, theaters: 3, addedToday: 2 }) }))

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="loc">{loc.pathname}{loc.search}</div>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/week" element={<><ListingsPage /><LocationProbe /></>} />
        <Route path="/week/:isoDate" element={<><ListingsPage /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

// the tests address the week of Oct 12, 2026 by URL: pin the clock before it so it is never "this week" (which lives at /week)
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(dc(2026, 9, 1, 12, 0)) })
afterEach(() => vi.useRealTimers())

describe('ListingsPage (one week per page)', () => {
  it('renders exactly one week, the one in the URL, plus the status line', () => {
    renderAt('/week/2026-10-14')          // a Wednesday → snaps to its Monday
    expect(document.querySelectorAll('[data-week]')).toHaveLength(1)
    expect(document.querySelector('[data-week]')!.getAttribute('data-week')).toBe('2026-10-12')
    expect(screen.getByTestId('status-line')).toHaveTextContent('12 upcoming showtimes across 3 theaters · 2 added today')
  })

  it('next / prev move the URL by a week and keep filters in the query string', () => {
    renderAt('/week/2026-11-16?theaters=afi-silver')   // far from "this week", which renders as "/"
    fireEvent.click(screen.getAllByLabelText('next week')[0])
    expect(screen.getByTestId('loc')).toHaveTextContent('/week/2026-11-23?theaters=afi-silver')
    fireEvent.click(screen.getAllByLabelText('previous week')[0])
    fireEvent.click(screen.getAllByLabelText('previous week')[0])
    expect(screen.getByTestId('loc')).toHaveTextContent('/week/2026-11-09?theaters=afi-silver')
    expect(document.querySelectorAll('[data-week]')).toHaveLength(1)
  })

  it('arrow keys page through weeks', () => {
    renderAt('/week/2026-10-12')
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByTestId('loc')).toHaveTextContent('/week/2026-10-19')
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(screen.getByTestId('loc')).toHaveTextContent('/week/2026-10-12')
  })

  it('picking a date in the popup jumps to that date\'s week', () => {
    renderAt('/week/2026-10-12')
    fireEvent.click(screen.getAllByLabelText('jump to date')[0])
    fireEvent.click(screen.getByLabelText('next month'))         // October → November
    fireEvent.click(screen.getByTestId('pick-2026-11-12'))     // a Thursday → its Monday
    expect(screen.getByTestId('loc')).toHaveTextContent('/week/2026-11-09')
  })

  it('the view toggle switches to the chronological list and back', () => {
    renderAt('/week/2026-10-12')
    fireEvent.click(screen.getByRole('button', { name: 'by time' }))
    expect(screen.getByTestId('loc')).toHaveTextContent('view=list')
    fireEvent.click(screen.getByRole('button', { name: 'by film' }))
    expect(screen.getByTestId('loc')).not.toHaveTextContent('view=')
  })
})
