import { describe, it, expect } from 'vitest'
import { posterCandidates, sharedImages } from './posters'
import { groupByFilm } from './films'
import { screening } from '@/test/fixtures'

describe('posters', () => {
  it('treats an image used by several films as a logo, not a poster', () => {
    const logo = 'https://loc.gov/packard-logo.jpg'
    const rows = [
      screening('a', '2026-10-10T20:00:00Z', 'Gilda', { poster_url: logo }),
      screening('b', '2026-10-11T20:00:00Z', 'Gilda', { poster_url: logo }),
      screening('c', '2026-10-10T20:00:00Z', 'Laura', { poster_url: logo }),
      screening('d', '2026-10-10T20:00:00Z', 'Heat', { poster_url: 'https://x/heat.jpg' }),
    ]
    expect(sharedImages(rows)).toEqual(new Set([logo]))
  })

  it('prefers the TMDB poster, then TMDB images, then theater artwork', () => {
    const [film] = groupByFilm([
      screening('a', '2026-10-10T20:00:00Z', 'Heat', { poster_url: 'https://alamo/heat.jpg' }),
      screening('b', '2026-10-10T21:00:00Z', 'Heat', { poster_url: 'https://image.tmdb.org/t/p/w342/heat.jpg' }),
      screening('c', '2026-10-10T22:00:00Z', 'Heat', { tmdb_poster: 'https://image.tmdb.org/t/p/w342/best.jpg' }),
      screening('d', '2026-10-10T23:00:00Z', 'Heat', { poster_url: 'https://logo.jpg' }),
    ])
    expect(posterCandidates(film, new Set(['https://logo.jpg']))).toEqual([
      'https://image.tmdb.org/t/p/w342/best.jpg',
      'https://image.tmdb.org/t/p/w342/heat.jpg',
      'https://alamo/heat.jpg',
    ])
  })
})
