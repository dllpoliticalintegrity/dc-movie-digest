import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { FilterPanel } from '@/components/filters/FilterPanel'
import { FilmPopout } from '@/components/posters/FilmPopout'
import { groupByFilm } from '@/lib/films'
import { screening, dc } from '@/test/fixtures'
import { FilmRow } from './FilmRow'
import { PhoneMonth } from './PhoneMonth'

// a phone: jsdom has no matchMedia of its own, which is why every other test sees the wide layout
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(dc(2026, 10, 14, 12, 0))
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const at = (id: string, day: number, hour: number, theater: string, extra = {}) =>
  screening(id, dc(2026, 10, day, hour, 0).toISOString(), 'Chinatown', { film_year: 1974, theater, ...extra })

describe('phone layout', () => {
  it('lists a film\'s times under each theater, folding past the second', () => {
    const [film] = groupByFilm([
      at('a', 14, 19, 'afi-silver', { format: '35mm' }), at('b', 14, 21, 'afi-silver'),
      at('c', 14, 20, 'suns-cinema', { format: 'digital' }), at('d', 14, 20, 'alamo-dc'), at('e', 14, 22, 'avalon'),
    ])
    const onSelect = vi.fn()
    render(<MemoryRouter><ul><FilmRow film={film} onSelect={onSelect} /></ul></MemoryRouter>)
    expect(screen.getAllByText('AFI Silver')).toHaveLength(1)
    expect(screen.getByRole('link', { name: '7pm, AFI Silver, 35mm' })).toHaveAttribute('href', '/screening/a')
    expect(screen.queryByText('Digital')).toBeNull()
    expect(screen.queryByRole('link', { name: /^10pm/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '2 more theaters' }))
    fireEvent.click(screen.getByRole('link', { name: /^10pm/ }))
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'e' }))
  })

  it('a film\'s sheet leads with what is still to come', () => {
    const [film] = groupByFilm([at('old', 13, 19, 'afi-silver'), at('next', 15, 20, 'afi-silver')])
    render(<MemoryRouter><FilmPopout film={film} onClose={() => {}} onSelect={() => {}} /></MemoryRouter>)
    expect(screen.queryByText('FRIDAY, NOV 13')).toBeNull()
    expect(screen.getByText('SUNDAY, NOV 15')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 earlier showtime' }))
    expect(screen.getByText('FRIDAY, NOV 13')).toBeInTheDocument()
  })

  it('the month opens on today and shows the films of the day picked', () => {
    const rows = [at('a', 14, 19, 'afi-silver'), screening('h', dc(2026, 10, 20, 20, 0).toISOString(), 'Heat', { film_year: 1995, format: '35mm' })]
    const month = (m: number) => <MemoryRouter><PhoneMonth key={m} year={2026} month={m} screenings={rows} loading={false} onSelect={() => {}} /></MemoryRouter>
    render(month(10))
    expect(screen.getByRole('heading', { name: 'Saturday, Nov 14' })).toBeInTheDocument()
    expect(screen.getByText('Chinatown')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Friday, Nov 20: 1 showtime, film prints' }))
    expect(screen.getByText('Heat')).toBeInTheDocument()
    expect(screen.queryByText('Chinatown')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Saturday, Nov 21: 0 showtimes' }))
    expect(screen.getByText(/Nothing listed this day/)).toBeInTheDocument()
  })

  it('the full filters open as a sheet', () => {
    const onToggleTheater = vi.fn()
    render(
      <FilterPanel theaters={['afi-silver']} formats={[]} era="all" view="films" onToggleTheater={onToggleTheater}
        onSetTheaters={() => {}} onToggleFormat={() => {}} onSetEra={() => {}} onSetView={() => {}} onClear={() => {}} />,
    )
    expect(screen.getByRole('button', { name: 'clear' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    const sheet = screen.getByRole('dialog', { name: 'Filters' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Suns Cinema' }))
    expect(onToggleTheater).toHaveBeenCalledWith('suns-cinema')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Show films' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
