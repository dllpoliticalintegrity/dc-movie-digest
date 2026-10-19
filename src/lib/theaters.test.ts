import { describe, it, expect } from 'vitest'
import { THEATERS, ALL_THEATERS, AREAS, theaterBySlug, theaterName, theaterCode, theatersInArea, SOURCES, MULTIPLEX_SLUGS, MULTIPLEX_CHAINS, chainList, isMultiplex, multiplexSpecialsFilter } from './theaters'

describe('theater registry', () => {
  it('every theater points at a known area and every enabled theater at an enabled source', () => {
    const areas = new Set(AREAS.map(a => a.slug))
    const sources = new Set(SOURCES.map(s => s.key))
    for (const t of ALL_THEATERS) expect(areas.has(t.area), `${t.slug} area`).toBe(true)
    for (const t of THEATERS) expect(sources.has(t.source!), `${t.slug} source`).toBe(true)
  })

  it('slugs are unique', () => {
    expect(new Set(ALL_THEATERS.map(t => t.slug)).size).toBe(ALL_THEATERS.length)
  })

  it('looks theaters up by slug and falls back to the slug for unknown ones', () => {
    expect(theaterBySlug('afi-silver')?.name).toContain('AFI Silver')
    expect(theaterName('afi-silver')).toBe('AFI Silver')
    expect(theaterName('nope')).toBe('nope')
    expect(theatersInArea('silver-spring-and-takoma').map(t => t.slug)).toContain('afi-silver')
  })

  it('gives every covered theater a short calendar code', () => {
    for (const t of THEATERS) expect(theaterCode(t.slug).length, t.slug).toBeLessThanOrEqual(9)
    expect(theaterCode('afi-silver')).toBe('AFI')
    expect(theaterCode('alamo-crystal-city')).toBe('AlamoCC')
    expect(theaterCode('nope')).toBe('nope')
  })
})

describe('multiplexes', () => {
  it('flags the chain theaters; the AMC and Regal ones each carry a Fandango id', () => {
    expect(MULTIPLEX_SLUGS).toContain('amc-georgetown')
    expect(MULTIPLEX_SLUGS).toContain('regal-gallery-place')
    expect(MULTIPLEX_SLUGS).toContain('look-tysons')
    expect(isMultiplex('afi-silver')).toBe(false)
    expect(isMultiplex('angelika-mosaic')).toBe(true)
    expect(MULTIPLEX_CHAINS).toEqual(['AMC', 'Angelika', 'LOOK', 'Regal'])
    expect(chainList(['AMC', 'Regal', 'LOOK'])).toBe('AMC, Regal and LOOK')
    expect(chainList(['AMC'])).toBe('AMC')
    for (const slug of MULTIPLEX_SLUGS) {
      const t = theaterBySlug(slug)
      if (t?.source === 'amc' || t?.source === 'regal') expect(t.fandango_id, slug).toMatch(/^[A-Z]{5}$/)
    }
  })

  it('builds a specials filter scoped to the multiplexes in the query', () => {
    const f = multiplexSpecialsFilter(['afi-silver', 'regal-majestic'], new Date(2026, 5, 1))
    expect(f).toBe('theater.not.in.(regal-majestic),series.not.is.null,format.in.(35mm,70mm,16mm,imax70),film_year.lte.2024')
    expect(multiplexSpecialsFilter(['afi-silver'])).toBeNull()
  })
})
