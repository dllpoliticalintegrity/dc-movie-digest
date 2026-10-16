import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ComponentProps } from 'react'
import { WeekSection } from './WeekSection'
import type { ScreeningRow } from '@/lib/supabase-types'
import { screening } from '@/test/fixtures'

const hook = vi.fn<() => { screenings: ScreeningRow[]; loading: boolean; error: string | null }>()
vi.mock('@/hooks/useScreenings', () => ({ useScreeningsForWeek: () => hook() }))

const monday = new Date('2026-10-12T00:00:00Z')

function renderSection(props: Partial<ComponentProps<typeof WeekSection>> = {}) {
  return render(
    <MemoryRouter>
      <WeekSection weekStart={monday} theaters={null} formats={[]} era="all" view="films" hasFilters={false} onClearFilters={() => {}} onSelect={() => {}} {...props} />
    </MemoryRouter>,
  )
}

// the fixtures live in the week of Oct 12, 2026: pin the clock before it so that week is never "the current week"
beforeEach(() => { hook.mockReset(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 9, 1, 12, 0)) })
afterEach(() => vi.useRealTimers())

describe('WeekSection', () => {
  it('renders the week header and all seven day headings in order', () => {
    hook.mockReturnValue({ screenings: [], loading: false, error: null })
    renderSection()
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Oct 12 — Oct 18, 2026')
    const headings = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)
    expect(headings[0]).toContain('MON · OCT 12')
    expect(headings[6]).toContain('SUN · OCT 18')
    expect(screen.getAllByText('— nothing listed')).toHaveLength(7)
    expect(screen.getByText('0 SHOWTIMES')).toBeInTheDocument()
  })

  it('starts the current week at today, leaving the days already gone out', () => {
    vi.setSystemTime(new Date(2026, 9, 15, 12, 0))   // Thursday, Oct 15, in the week shown
    hook.mockReturnValue({
      screenings: [
        screening('past', new Date(2026, 9, 13, 19, 0).toISOString(), 'Gone'),
        screening('today', new Date(2026, 9, 15, 19, 0).toISOString(), 'Heat'),
        screening('later', new Date(2026, 9, 17, 19, 0).toISOString(), 'Chinatown'),
      ],
      loading: false, error: null,
    })
    renderSection()
    const headings = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)
    expect(headings).toHaveLength(4)
    expect(headings[0]).toContain('THU · OCT 15')
    expect(headings[0]).toContain('TODAY')
    expect(headings[3]).toContain('SUN · OCT 18')
    expect(screen.queryByText('Gone')).toBeNull()
    expect(screen.getByText('2 SHOWTIMES')).toBeInTheDocument()   // the past day's showtime is not counted either
  })

  it('groups a film\'s showtimes across theaters on its day', () => {
    const wed7 = new Date(2026, 9, 14, 19, 0).toISOString()
    const wed9 = new Date(2026, 9, 14, 21, 30).toISOString()
    hook.mockReturnValue({
      screenings: [
        screening('b', wed9, 'Chinatown', { theater: 'suns-cinema', film_year: 1974 }),
        screening('a', wed7, 'Chinatown', { film_year: 1974, format: '35mm', director: 'Roman Polanski' }),
      ],
      loading: false, error: null,
    })
    renderSection()
    const wed = screen.getByTestId('day-2026-10-14')
    expect(within(wed).getAllByText('Chinatown')).toHaveLength(1)   // one film row, two showtimes
    const chips = within(wed).getAllByRole('link').map(b => b.textContent).filter(t => /^\d/.test(t ?? ''))   // the showtime chips; the title link comes first
    expect(chips[0]).toContain('7pm')
    expect(chips[0]).toContain('AFI Silver')
    expect(chips[0]).toContain('35mm')
    expect(chips[1]).toContain('9:30pm')
    expect(chips[1]).toContain('Suns Cinema')
    expect(within(wed).getByText('dir. Roman Polanski')).toBeInTheDocument()
    expect(screen.getByText('2 SHOWTIMES')).toBeInTheDocument()
    expect(screen.getAllByText('— nothing listed')).toHaveLength(6)
  })

  it('shows one row per showtime in list view', () => {
    const fri = new Date(2026, 9, 16, 20, 0).toISOString()
    hook.mockReturnValue({ screenings: [screening('x', fri, 'Heat'), screening('y', fri, 'Heat', { theater: 'suns-cinema' })], loading: false, error: null })
    renderSection({ view: 'list' })
    expect(screen.getAllByText('Heat')).toHaveLength(2)
  })

  it('calls onSelect with the showtime that was clicked', () => {
    const onSelect = vi.fn()
    hook.mockReturnValue({ screenings: [screening('x', new Date(2026, 9, 13, 19, 0).toISOString(), 'Heat')], loading: false, error: null })
    renderSection({ onSelect })
    fireEvent.click(screen.getByText('7pm'))
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'x' }))
  })

  it('offers to clear filters when filters hide every screening', () => {
    const clear = vi.fn()
    hook.mockReturnValue({ screenings: [], loading: false, error: null })
    renderSection({ hasFilters: true, onClearFilters: clear })
    fireEvent.click(screen.getByText('Clear filters'))
    expect(clear).toHaveBeenCalled()
  })

  it('surfaces a load error', () => {
    hook.mockReturnValue({ screenings: [], loading: false, error: 'boom' })
    renderSection()
    expect(screen.getByText(/Could not load this week: boom/)).toBeInTheDocument()
  })
})
