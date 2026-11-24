import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { PostersPage } from './PostersPage'
import { sortFilms } from '@/lib/posterSort'
import { screening } from '@/test/fixtures'
import { groupByFilm } from '@/lib/films'
import type { ScreeningRow } from '@/lib/supabase-types'

const rows: ScreeningRow[] = [
  screening('a', new Date(2026, 10, 16, 19, 0).toISOString(), 'Chinatown', { film_year: 1974, format: '35mm', tmdb_poster: 'https://image.tmdb.org/t/p/w342/c.jpg', director: 'Roman Polanski' }),
  screening('b', new Date(2026, 10, 18, 21, 30).toISOString(), 'Chinatown', { film_year: 1974, theater: 'suns-cinema', tmdb_poster: 'https://image.tmdb.org/t/p/w342/c.jpg' }),
  screening('c', new Date(2026, 10, 17, 20, 0).toISOString(), 'Brand New Thing', { film_year: 2026, theater: 'alamo-dc' }),
  screening('d', new Date(2026, 10, 17, 22, 0).toISOString(), 'Brand New Thing', { film_year: 2026, theater: 'alamo-dc' }),
  screening('e', new Date(2026, 10, 19, 22, 0).toISOString(), 'Brand New Thing', { film_year: 2026, theater: 'alamo-crystal-city' }),
  // a film whose only showtime that week has already passed (the hook is mocked, so it lands in any week asked for)
  screening('old', new Date(2026, 9, 6, 19, 0).toISOString(), 'Gone Already', { film_year: 1960 }),
]
vi.mock('@/hooks/useScreenings', () => ({ useScreeningsForWeek: () => ({ screenings: rows, loading: false, error: null }) }))
vi.mock('@/hooks/useStats', () => ({ useStats: () => null }))

// Pin the clock (Date only, so async queries keep working): after "Gone Already" (Oct 6), before every other fixture showtime.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 9, 9, 12, 0)) })
afterEach(() => { vi.useRealTimers() })

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="loc">{loc.pathname}{loc.search}</div>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<><PostersPage /><LocationProbe /></>} />
        <Route path="/posters/:isoDate" element={<><PostersPage /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('PostersPage', () => {
  it('shows one poster per film for the week: the TMDB poster, or a typographic card', () => {
    renderAt('/posters/2026-11-16')
    const grid = screen.getByTestId('poster-grid')
    expect(within(grid).getAllByRole('listitem')).toHaveLength(3)
    expect(within(grid).getByAltText('Poster for Chinatown')).toHaveAttribute('src', 'https://image.tmdb.org/t/p/w342/c.jpg')
    expect(within(grid).getByRole('img', { name: 'No poster for Brand New Thing' })).toBeInTheDocument()
    expect(screen.getByText('3 FILMS THIS WEEK')).toBeInTheDocument()
  })

  it('"featured" puts film prints and older films first; "most showtimes" reorders', () => {
    renderAt('/posters/2026-11-16')
    const titles = () => within(screen.getByTestId('poster-grid')).getAllByRole('link').map(b => b.getAttribute('aria-label'))
    expect(titles()[0]).toMatch(/^Chinatown \(1974\)/)
    fireEvent.click(screen.getByRole('button', { name: 'most showtimes' }))
    expect(titles()[0]).toMatch(/^Brand New Thing/)
  })

  it('a poster opens the film\'s showtimes for the week, grouped by day', () => {
    renderAt('/posters/2026-11-16')
    const poster = screen.getByRole('link', { name: /^Chinatown \(1974\): 2 showtimes this week/ })
    expect(poster).toHaveAttribute('href', expect.stringMatching(/^\/screening\//))
    fireEvent.click(poster)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Chinatown (1974)')
    expect(dialog).toHaveTextContent('dir. Roman Polanski')
    expect(dialog).toHaveTextContent('2 SHOWTIMES · 2 THEATERS THIS WEEK')
    expect(within(dialog).getByText('MONDAY, NOV 16')).toBeInTheDocument()
    expect(within(dialog).getByText('WEDNESDAY, NOV 18')).toBeInTheDocument()
    const chips = within(dialog).getAllByRole('link').filter(b => /pm/.test(b.textContent ?? ''))
    expect(chips.map(c => c.textContent)).toEqual(['7pmAFI Silver35mm', '9:30pmSuns Cinema'])
  })

  it('a showtime opens its detail above the popout; Escape closes them one at a time', () => {
    renderAt('/posters/2026-11-16')
    fireEvent.click(screen.getByRole('link', { name: /^Brand New Thing/ }))
    const chip = within(screen.getByRole('dialog')).getAllByRole('link').find(b => b.textContent?.startsWith('8pm'))!
    fireEvent.click(chip)
    expect(screen.getAllByRole('dialog')).toHaveLength(2)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('week navigation stays on the poster wall and keeps filters', () => {
    renderAt('/posters/2027-03-01?era=rerelease')
    fireEvent.click(screen.getAllByLabelText('next week')[0])
    expect(screen.getByTestId('loc')).toHaveTextContent('/posters/2027-03-08?era=rerelease')
  })
})

describe('sortFilms', () => {
  it('sorts featured, by showtime count, and a–z', () => {
    const films = groupByFilm(rows.filter(r => r.id !== 'old'))
    const now = new Date(2026, 9, 9)
    expect(sortFilms(films, 'featured', now).map(f => f.title)).toEqual(['Chinatown', 'Brand New Thing'])
    expect(sortFilms(films, 'most', now).map(f => f.title)).toEqual(['Brand New Thing', 'Chinatown'])
    expect(sortFilms(films, 'az', now).map(f => f.title)).toEqual(['Brand New Thing', 'Chinatown'])
  })

  it('moves films whose showtimes have all passed to the end, whatever the sort', () => {
    const films = groupByFilm(rows)   // "Gone Already" (1960, Oct 6) would lead "featured" and "a–z" on its own merits
    const now = new Date(2026, 9, 9)
    expect(sortFilms(films, 'featured', now).map(f => f.title)).toEqual(['Chinatown', 'Brand New Thing', 'Gone Already'])
    expect(sortFilms(films, 'az', now).map(f => f.title)).toEqual(['Brand New Thing', 'Chinatown', 'Gone Already'])
    expect(sortFilms(films, 'most', now).map(f => f.title)).toEqual(['Brand New Thing', 'Chinatown', 'Gone Already'])
    // before any of them has happened, the natural order holds
    expect(sortFilms(films, 'az', new Date(2026, 9, 1)).map(f => f.title)).toEqual(['Brand New Thing', 'Chinatown', 'Gone Already'])
    expect(sortFilms(films, 'featured', new Date(2026, 9, 1)).map(f => f.title)).toEqual(['Chinatown', 'Gone Already', 'Brand New Thing'])
  })

  it('greys out a film whose showtimes this week have all passed', () => {
    renderAt('/posters/2026-10-05')
    const gone = screen.getByRole('link', { name: 'Gone Already (1960): 1 showtime this week, all passed' })
    expect(gone.closest('li')).toHaveAttribute('data-over', 'true')
    expect(gone).toHaveTextContent('no more showtimes this week')
    expect(gone.querySelector('.grayscale')).not.toBeNull()
    const live = screen.getByRole('link', { name: /^Chinatown/ })
    expect(live.closest('li')).not.toHaveAttribute('data-over')
    expect(live.querySelector('.grayscale')).toBeNull()
    // and it sits at the end of the wall
    const items = within(screen.getByTestId('poster-grid')).getAllByRole('listitem')
    expect(items.at(-1)).toHaveAttribute('data-over', 'true')
  })

  it('is the home page: this week lives at / and other weeks at /posters/:date', () => {
    renderAt('/?era=rerelease')
    fireEvent.click(screen.getAllByLabelText('next week')[0])
    expect(screen.getByTestId('loc').textContent).toMatch(/^\/posters\/\d{4}-\d{2}-\d{2}\?era=rerelease$/)
    fireEvent.click(screen.getAllByLabelText('previous week')[0])
    expect(screen.getByTestId('loc')).toHaveTextContent('/?era=rerelease')
  })
})
