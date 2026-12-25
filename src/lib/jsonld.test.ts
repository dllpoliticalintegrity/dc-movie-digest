import { describe, it, expect } from 'vitest'
import { directorLd, isOnlineOnly, siteLd, postalAddress, screeningEventLd, movieTheaterLd, jsonLdScript } from './jsonld'
import type { SeoRegistry } from './seo'

const reg: SeoRegistry = {
  site: { name: 'Da MoVies', url: 'https://damovies.org', tagline: '' },
  theaters: [{ slug: 'afi-silver', name: 'AFI Silver Theatre and Cultural Center', short_name: 'AFI Silver', address: '8633 Colesville Rd, Silver Spring, MD 20910', neighborhood: 'x', area: 'y', url: 'https://silver.afi.com/', lat: 38.996588, lng: -77.027706, notes: 'Three screens' }],
  areas: [],
}
const row = {
  id: 'e1', title: 'Chinatown', film_year: 1974, director: 'Roman Polanski', runtime_min: 130, format: '35mm', series: 'Noir City DC',
  description: 'Jake Gittes takes a case.', start_at: '2026-10-17T23:30:00Z', end_at: null, theater: 'afi-silver', cost_text: 'Free', url: 'https://silver.afi.com/x',
  poster_url: null, tmdb_poster: 'https://image.tmdb.org/t/p/w342/x.jpg',
}

describe('postalAddress', () => {
  it('splits a US street address', () => {
    expect(postalAddress('8633 Colesville Rd, Silver Spring, MD 20910')).toEqual({
      '@type': 'PostalAddress', streetAddress: '8633 Colesville Rd', addressLocality: 'Silver Spring', addressRegion: 'MD', postalCode: '20910', addressCountry: 'US',
    })
    expect(postalAddress('4th St & Constitution Ave NW, Washington, DC 20565')).toMatchObject({ streetAddress: '4th St & Constitution Ave NW', addressLocality: 'Washington', addressRegion: 'DC' })
  })
  it('keeps anything else as text', () => {
    expect(postalAddress('Somewhere on the Mall')).toBe('Somewhere on the Mall')
  })
})

describe('screeningEventLd', () => {
  it('describes the event, the film, the theater and the offer', () => {
    const ld = screeningEventLd(row, reg)
    expect(ld).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'ScreeningEvent',
      name: 'Chinatown (1974)',
      startDate: '2026-10-17T19:30:00-04:00',
      image: 'https://image.tmdb.org/t/p/w780/x.jpg',
      url: 'https://damovies.org/screening/e1',
      videoFormat: '35mm',
      isAccessibleForFree: true,
      superEvent: { '@type': 'EventSeries', name: 'Noir City DC' },
      workPresented: { '@type': 'Movie', name: 'Chinatown', dateCreated: '1974', duration: 'PT130M', director: { '@type': 'Person', name: 'Roman Polanski' }, image: 'https://image.tmdb.org/t/p/w780/x.jpg' },
      location: { '@type': 'MovieTheater', name: 'AFI Silver Theatre and Cultural Center', url: 'https://damovies.org/theaters/afi-silver', sameAs: 'https://silver.afi.com/', geo: { '@type': 'GeoCoordinates', latitude: 38.996588, longitude: -77.027706 } },
      offers: { '@type': 'Offer', url: 'https://silver.afi.com/x', description: 'Free', price: '0', priceCurrency: 'USD' },
    })
    expect(ld).not.toHaveProperty('endDate')
  })

  it('leaves out what the row lacks and names an unknown theater by slug', () => {
    const ld = screeningEventLd({ ...row, theater: 'gone', film_year: null, director: null, runtime_min: null, format: null, series: null, cost_text: '$13', url: null, description: null, tmdb_poster: null, end_at: '2026-10-18T01:40:00Z' }, reg)
    expect(ld.name).toBe('Chinatown')
    expect(ld.endDate).toBe('2026-10-17T21:40:00-04:00')
    expect(ld.location).toEqual({ '@type': 'MovieTheater', name: 'gone' })
    expect(ld.workPresented).toEqual({ '@type': 'Movie', name: 'Chinatown' })
    for (const k of ['videoFormat', 'isAccessibleForFree', 'superEvent', 'offers', 'description', 'image']) expect(ld).not.toHaveProperty(k)
  })
})

describe('offers', () => {
  const offer = (cost_text: string | null) => screeningEventLd({ ...row, cost_text }, reg).offers
  it('gives a price only when the theater states one, and says when a show is sold out', () => {
    expect(offer('Free. Register in advance (required)')).toMatchObject({ price: '0', priceCurrency: 'USD' })
    expect(offer('$13.50')).toMatchObject({ price: '13.50', priceCurrency: 'USD' })
    expect(offer('Sold out')).toMatchObject({ availability: 'https://schema.org/SoldOut' })
    for (const cost of ['Sold out', '$10-$15', 'Members $12', null]) expect(offer(cost)).not.toHaveProperty('price')
  })
})

describe('isOnlineOnly', () => {
  it('recognises an online program and leaves films alone', () => {
    expect(isOnlineOnly({ title: 'Virtual Artist Talk: Japanese Women in Animation' })).toBe(true)
    expect(isOnlineOnly({ title: 'Virtual Sexuality' })).toBe(false)
    expect(isOnlineOnly({ title: 'Artist Talk: Virtual Worlds' })).toBe(false)
  })
})

describe('siteLd', () => {
  it('names the site and its publisher, with other names and accounts when set', () => {
    const [web, org] = siteLd({ ...reg, site: { ...reg.site, alternate_names: ['DaMovies'], profiles: ['https://www.instagram.com/damovies202/'] } })
    expect(web).toEqual({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Da MoVies', alternateName: ['DaMovies'], url: 'https://damovies.org/' })
    expect(org).toMatchObject({ '@type': 'Organization', logo: 'https://damovies.org/icon-512.png', sameAs: ['https://www.instagram.com/damovies202/'] })
    expect(siteLd(reg)[1]).not.toHaveProperty('sameAs')
  })
})

describe('directorLd', () => {
  it('makes one Person per co-director and keeps suffixes with their name', () => {
    expect(directorLd('Roman Polanski')).toEqual({ '@type': 'Person', name: 'Roman Polanski' })
    expect(directorLd('Jason Hand, Fawn Veerasunthorn')).toEqual([{ '@type': 'Person', name: 'Jason Hand' }, { '@type': 'Person', name: 'Fawn Veerasunthorn' }])
    expect(directorLd('Joel Coen & Ethan Coen')).toHaveLength(2)
    expect(directorLd('Ron Clements and John Musker')).toHaveLength(2)
    expect(directorLd('Melvin Van Peebles, Jr., Spike Lee')).toEqual([{ '@type': 'Person', name: 'Melvin Van Peebles, Jr.' }, { '@type': 'Person', name: 'Spike Lee' }])
  })
})

describe('movieTheaterLd', () => {
  it('nests the upcoming screenings as events without repeating the context', () => {
    const ld = movieTheaterLd(reg.theaters[0], [row], reg)
    expect(ld).toMatchObject({ '@context': 'https://schema.org', '@type': 'MovieTheater', name: 'AFI Silver Theatre and Cultural Center', description: 'Three screens' })
    const events = ld.event as Array<Record<string, unknown>>
    expect(events).toHaveLength(1)
    expect(events[0]['@type']).toBe('ScreeningEvent')
    expect(events[0]).not.toHaveProperty('@context')
    expect(movieTheaterLd(reg.theaters[0], [{ ...row, title: 'Virtual Artist Talk' }], reg)).not.toHaveProperty('event')
    expect(movieTheaterLd(reg.theaters[0], [], reg)).not.toHaveProperty('event')
  })
})

describe('jsonLdScript', () => {
  it('cannot close the script tag early', () => {
    expect(jsonLdScript({ name: '</script><b>' })).toBe('{"name":"\\u003c/script>\\u003cb>"}')
  })
})
