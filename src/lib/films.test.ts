import { describe, it, expect } from 'vitest'
import { groupByFilm, groupByDay, filmKey, filmTitle } from './films'
import { screening } from '@/test/fixtures'

describe('films', () => {
  it('keys films by normalized title and year', () => {
    expect(filmKey({ title: 'Chinatown', film_year: 1974 })).toBe('chinatown|1974')
    expect(filmKey({ title: 'CHINATOWN!', film_year: 1974 })).toBe('chinatown|1974')
    expect(filmKey({ title: 'Heat', film_year: null })).toBe('heat|')
  })

  it('groups showtimes of one film across theaters, earliest film first', () => {
    const rows = [
      screening('b', '2026-10-10T23:30:00Z', 'Heat', { theater: 'suns-cinema', film_year: 1995 }),
      screening('a', '2026-10-10T20:00:00Z', 'Chinatown', { film_year: 1974, director: 'Roman Polanski' }),
      screening('c', '2026-10-10T22:00:00Z', 'Heat', { film_year: 1995, runtime_min: 170 }),
    ]
    const films = groupByFilm(rows)
    expect(films.map(f => f.title)).toEqual(['Chinatown', 'Heat'])
    expect(films[1].showtimes.map(s => s.id)).toEqual(['c', 'b'])
    expect(films[1].runtime_min).toBe(170)      // filled from any showtime that has it
    expect(films[0].director).toBe('Roman Polanski')
  })

  it('buckets screenings onto the local calendar day', () => {
    const late = new Date(2026, 9, 10, 23, 0).toISOString()
    const early = new Date(2026, 9, 11, 9, 0).toISOString()
    const byDay = groupByDay([screening('x', early, 'A'), screening('y', late, 'B')])
    expect(Object.keys(byDay).sort()).toEqual(['2026-10-10', '2026-10-11'])
    expect(byDay['2026-10-10'][0].title).toBe('B')
  })

  it('formats a film title with its year when known', () => {
    expect(filmTitle({ title: 'Heat', film_year: 1995 })).toBe('Heat (1995)')
    expect(filmTitle({ title: 'Heat', film_year: null })).toBe('Heat')
  })
})
