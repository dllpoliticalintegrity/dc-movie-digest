import { describe, it, expect } from 'vitest'
import { routeMeta, screeningMeta, clip, whenInDC, DEFAULT_DESCRIPTION, DESCRIPTION_MAX, type SeoRegistry } from './seo'

const reg: SeoRegistry = {
  site: { name: 'Da MoVies', url: 'https://damovies.org/', tagline: 'tag' },
  theaters: [
    { slug: 'afi-silver', name: 'AFI Silver Theatre and Cultural Center', short_name: 'AFI Silver', address: '8633 Colesville Rd, Silver Spring, MD 20910', neighborhood: 'Downtown Silver Spring', area: 'silver-spring-and-takoma', url: 'https://silver.afi.com/', notes: 'Three screens; 35mm and 70mm' },
    { slug: 'amc-georgetown', name: 'AMC Georgetown 14', short_name: 'AMC Georgetown', address: '3111 K St NW, Washington, DC 20007', neighborhood: 'Georgetown', area: 'northwest-dc', url: 'https://amc.com', multiplex: true },
  ],
  areas: [{ slug: 'silver-spring-and-takoma', name: 'Silver Spring / Takoma', blurb: 'AFI Silver and the Regal Majestic' }, { slug: 'northwest-dc', name: 'Northwest DC' }],
}

describe('routeMeta', () => {
  it('gives the home page the site-wide title and a canonical without a trailing slash', () => {
    const m = routeMeta('/', reg)
    expect(m.title).toBe('Da MoVies: Repertory & Art-House Movie Showtimes in Washington, DC')
    expect(m.description).toBe(DEFAULT_DESCRIPTION)
    expect(m.canonical).toBe('https://damovies.org')
    expect(m.image).toBe('https://damovies.org/og.png')
    expect(m).toMatchObject({ imageAlt: 'Da MoVies: tag', imageWidth: 1200, imageHeight: 630 })
    expect(m.status).toBe(200)
    expect(m.noindex).toBeUndefined()
  })

  it('names the month, week and poster-week pages after their dates', () => {
    expect(routeMeta('/month/2026-11', reg).title).toBe('Movies in DC in November 2026 | Da MoVies')
    expect(routeMeta('/week', reg).title).toBe("This week's movies in DC | Da MoVies")
    expect(routeMeta('/week/2026-10-12', reg).title).toBe('Movies in DC, week of October 12, 2026 | Da MoVies')
    expect(routeMeta('/calendar', reg).title).toBe("This month's movies in DC: calendar | Da MoVies")
    expect(routeMeta('/posters', reg)).toEqual(routeMeta('/', reg))   // redirects home
    expect(routeMeta('/newsletter/thanks', reg)).toMatchObject({ title: 'Check your inbox | Da MoVies', noindex: true, status: 200 })
    expect(routeMeta('/instagram', reg)).toMatchObject({ title: 'Instagram posts | Da MoVies', noindex: true, status: 200 })
    expect(routeMeta('/posters/2026-10-12/', reg).title).toBe('Films in DC, week of October 12, 2026: posters | Da MoVies')
    expect(routeMeta('/posters/2026-10-12/', reg).canonical).toBe('https://damovies.org/posters/2026-10-12')
  })

  it('describes a theater from the registry and an area from its blurb and theaters', () => {
    const t = routeMeta('/theaters/afi-silver', reg)
    expect(t.title).toBe('AFI Silver Theatre and Cultural Center: showtimes and upcoming films | Da MoVies')
    expect(t.description).toBe('Showtimes at AFI Silver Theatre and Cultural Center, 8633 Colesville Rd, Silver Spring, MD 20910, updated daily. Three screens; 35mm and 70mm.')
    expect(t.canonical).toBe('https://damovies.org/theaters/afi-silver')
    const a = routeMeta('/areas/silver-spring-and-takoma', reg)
    expect(a.title).toBe('Movies in Silver Spring / Takoma | Da MoVies')
    expect(a.description).toBe('AFI Silver and the Regal Majestic. Upcoming screenings at AFI Silver.')
    expect(routeMeta('/theaters', reg).title).toBe('DC-area theaters: repertory, art house, museums | Da MoVies')
    expect(routeMeta('/about', reg).title).toBe('About: a daily guide to DC repertory cinema | Da MoVies')
  })

  it('keeps every description within what search results show', () => {
    const paths = ['/', '/calendar', '/month/2026-10', '/week', '/week/2026-10-12', '/posters/2026-10-12', '/theaters', '/areas', '/map', '/about', '/newsletter',
      ...reg.theaters.map(t => `/theaters/${t.slug}`), ...reg.areas.map(a => `/areas/${a.slug}`)]
    for (const path of paths) expect(routeMeta(path, reg).description.length, path).toBeLessThanOrEqual(DESCRIPTION_MAX)
  })

  it('marks unknown theaters, areas, dates and paths noindex with a 404', () => {
    for (const path of ['/theaters/nope', '/areas/nope', '/month/2026-13', '/week/2026-02-30', '/nope', '/about/x', '/a/b/c']) {
      const m = routeMeta(path, reg)
      expect(m.status, path).toBe(404)
      expect(m.noindex, path).toBe(true)
    }
  })

  it('leaves a screening page to screeningMeta once the row is known', () => {
    const m = routeMeta('/screening/abc', reg)
    expect(m.screeningId).toBe('abc')
    expect(m.status).toBe(200)
    expect(m.type).toBe('article')
  })
})

describe('screeningMeta', () => {
  const row = {
    id: 'e1', title: 'Chinatown', film_year: 1974, director: 'Roman Polanski', runtime_min: 130, format: '35mm', series: 'Noir City DC',
    description: 'Jake Gittes takes a case. '.repeat(20), start_at: '2026-10-17T23:30:00Z', theater: 'afi-silver', cost_text: '$13',
    poster_url: null, tmdb_poster: 'https://image.tmdb.org/t/p/w342/x.jpg',
  }

  it('puts the film, theater and DC-local time in the title and the facts in the description', () => {
    const m = screeningMeta(row, reg)
    expect(m.title).toBe('Chinatown (1974) at AFI Silver, Sat, Oct 17, 7:30pm | Da MoVies')
    expect(m.description.startsWith('Chinatown (1974) at AFI Silver Theatre and Cultural Center on Sat, Oct 17, 7:30pm (Noir City DC · directed by Roman Polanski · 130 min · 35mm · $13).')).toBe(true)
    expect(m.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX)
    expect(m.description.endsWith('…')).toBe(true)
    expect(m.canonical).toBe('https://damovies.org/screening/e1')
    expect(m.image).toBe('https://image.tmdb.org/t/p/w342/x.jpg')
    expect(m.imageAlt).toBe('Poster for Chinatown (1974)')
    expect(m.imageWidth).toBeUndefined()
    expect(m.type).toBe('article')
  })

  it('falls back to the site image and the slug for a bare row', () => {
    const m = screeningMeta({ ...row, tmdb_poster: null, poster_url: '/relative.jpg', theater: 'gone', film_year: null, director: null, runtime_min: null, format: null, series: null, cost_text: null, description: null }, reg)
    expect(m.title).toBe('Chinatown at gone, Sat, Oct 17, 7:30pm | Da MoVies')
    expect(m.description).toBe('Chinatown at gone on Sat, Oct 17, 7:30pm.')
    expect(m.image).toBe('https://damovies.org/og.png')
    expect(m).toMatchObject({ imageAlt: 'Da MoVies: tag', imageWidth: 1200, imageHeight: 630 })
  })
})

describe('helpers', () => {
  it('whenInDC formats in Eastern time, dropping :00', () => {
    expect(whenInDC('2026-07-04T23:00:00Z')).toBe('Sat, Jul 4, 7pm')     // EDT
    expect(whenInDC('2026-01-10T00:15:00Z')).toBe('Fri, Jan 9, 7:15pm')  // EST, previous calendar day
  })

  it('clip cuts at a word and adds an ellipsis', () => {
    expect(clip('short')).toBe('short')
    expect(clip('one two three four five six', 14)).toBe('one two three…')
    expect(clip('a  b\n c')).toBe('a b c')
  })
})
