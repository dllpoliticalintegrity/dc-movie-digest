import { describe, it, expect } from 'vitest'
import { THEATERS, ALL_THEATERS, AREAS, theaterBySlug, theaterName, theaterCode, theatersInArea, SOURCES } from './theaters'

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
