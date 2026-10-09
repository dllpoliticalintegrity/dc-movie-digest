import { describe, it, expect } from 'vitest'
import { groupByFilm, groupByDay, filmKey, filmTitle, filmScore, topFilms } from './films'
import { screening } from '@/test/fixtures'

describe('films', () => {
  it('keys films by normalized title and year', () => {
    expect(filmKey({ title: 'Chinatown', film_year: 1974 })).toBe('chinatown|1974')
    expect(filmKey({ title: 'CHINATOWN!', film_year: 1974 })).toBe('chinatown|1974')
    expect(filmKey({ title: 'Heat', film_year: null })).toBe('heat|')
    expect(filmKey({ title: 'The Texas Chain Saw Massacre', film_year: 1974 }))
      .toBe(filmKey({ title: 'The Texas Chainsaw Massacre', film_year: 1974 }))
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

  it('scores film prints above older films above series screenings', () => {
    const [print, old, series, plain] = groupByFilm([
      screening('p', '2026-10-10T20:00:00Z', 'Print', { film_year: 2026, format: '35mm' }),
      screening('o', '2026-10-10T21:00:00Z', 'Old', { film_year: 1974 }),
      screening('s', '2026-10-10T22:00:00Z', 'Series', { film_year: 2026, series: 'Noir City DC' }),
      screening('n', '2026-10-10T23:00:00Z', 'Plain', { film_year: 2026, format: 'digital' }),
    ])
    expect(filmScore(print, 2026)).toBe(4)
    expect(filmScore(old, 2026)).toBe(2)
    expect(filmScore(series, 2026)).toBe(1)
    expect(filmScore(plain, 2026)).toBe(0)
  })

  it('picks the top n films and keeps them in time order', () => {
    const films = groupByFilm([
      screening('a', '2026-10-10T16:00:00Z', 'New A', { film_year: 2026 }),
      screening('b', '2026-10-10T17:00:00Z', 'New B', { film_year: 2026 }),
      screening('c', '2026-10-10T18:00:00Z', 'Old C', { film_year: 1950 }),
      screening('d', '2026-10-10T19:00:00Z', 'New D', { film_year: 2026 }),
      screening('e', '2026-10-10T23:00:00Z', 'Print E', { film_year: 1962, format: '70mm' }),
    ])
    const now = new Date(2026, 9, 9)
    expect(topFilms(films, 3, now).map(f => f.title)).toEqual(['New A', 'Old C', 'Print E'])
    expect(topFilms(films, 10, now)).toHaveLength(5)
  })
})

describe('groupByFilm near-duplicates', () => {
  it('folds a listing with no year into the same title with a year', () => {
    const films = groupByFilm([
      screening('a', '2026-10-10T20:00:00Z', 'Digger', { film_year: 2026, theater: 'bethesda-row' }),
      screening('b', '2026-10-10T21:00:00Z', 'Digger', { theater: 'alamo-dc' }),
      screening('c', '2026-10-10T22:00:00Z', 'DIGGER', { film_year: 2026, theater: 'avalon' }),
    ])
    expect(films).toHaveLength(1)
    expect(films[0].film_year).toBe(2026)
    expect(films[0].showtimes.map(s => s.id)).toEqual(['a', 'b', 'c'])
  })

  it('keeps different years apart and merges listings matched to the same TMDB film', () => {
    const films = groupByFilm([
      screening('a', '2026-10-10T20:00:00Z', 'Nosferatu', { film_year: 1922 }),
      screening('b', '2026-10-10T21:00:00Z', 'Nosferatu', { film_year: 2024 }),
      screening('c', '2026-10-10T22:00:00Z', "Pan's Labyrinth 20th Anniversary", { tmdb_id: 1417 }),
      screening('d', '2026-10-10T23:00:00Z', "Pan's Labyrinth", { film_year: 2006, tmdb_id: 1417 }),
    ])
    expect(films.map(f => `${f.title}|${f.film_year}|${f.showtimes.length}`)).toEqual([
      'Nosferatu|1922|1', 'Nosferatu|2024|1', "Pan's Labyrinth 20th Anniversary|2006|2",
    ])
  })
})
