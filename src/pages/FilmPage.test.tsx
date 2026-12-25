import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { FilmPage } from './FilmPage'
import { dc, screening } from '@/test/fixtures'
import { groupFilms } from '@/lib/filmPages'
import type { ScreeningRow } from '@/lib/supabase-types'

let rows: ScreeningRow[] = []
vi.mock('@/hooks/useFilm', () => ({ useFilm: () => ({ film: groupFilms(rows)[0] ?? null, loading: false, error: null }) }))

const show = () => render(<MemoryRouter initialEntries={['/films/chinatown-1974']}><Routes><Route path="/films/:slug" element={<FilmPage />} /></Routes></MemoryRouter>)
const at = (id: string, day: number, extra: Partial<ScreeningRow> = {}) =>
  screening(id, dc(2026, 10, day, 19).toISOString(), 'Chinatown', { film_year: 1974, director: 'Roman Polanski', ...extra })

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(dc(2026, 10, 1, 12)) })
afterEach(() => vi.useRealTimers())

describe('FilmPage', () => {
  it('shows the film, its theaters and the first week of showtimes, the rest on request', () => {
    rows = [...Array.from({ length: 10 }, (_, i) => at(`a${i}`, 2 + i)), at('s', 3, { theater: 'suns-cinema', title: 'Chinatown (Subtitled)' })]
    show()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Chinatown (1974)')
    expect(document.title).toBe('Chinatown (1974) showtimes in Washington, DC | Da MoVies')
    expect(screen.getByRole('link', { name: 'Suns Cinema' })).toHaveAttribute('href', '/theaters/suns-cinema')
    expect(within(screen.getByTestId('day-2026-11-03')).getByText('subtitled')).toBeInTheDocument()
    expect(screen.queryByTestId('day-2026-11-11')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '3 more days, through Wed, Nov 11' }))
    fireEvent.click(within(screen.getByTestId('day-2026-11-11')).getByRole('link'))
    expect(screen.getByRole('dialog')).toHaveTextContent('Chinatown (1974)')
  })

  it('says when a film was last shown, and when there is none', () => {
    rows = [at('old', 1, { start_at: dc(2026, 9, 20, 19).toISOString() })]
    const { unmount } = show()
    expect(screen.getByText('No showtimes right now. Last shown in the DC area on Tue, Oct 20.')).toBeInTheDocument()
    unmount()
    rows = []
    show()
    expect(screen.getByText('NOT SHOWING')).toBeInTheDocument()
  })
})
