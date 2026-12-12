import { describe, it, expect } from 'vitest'
import { byDay, dcDayKey, dcMidnight } from './body'
import type { SeoRegistry } from '../src/lib/seo'
import type { ScreeningLd } from './supabase'

const reg: SeoRegistry = {
  site: { name: 'Da MoVies', url: 'https://damovies.org', tagline: 't' },
  theaters: [{ slug: 'afi-silver', name: 'AFI Silver Theatre', short_name: 'AFI Silver', address: '', neighborhood: '', area: 'a', url: '' }],
  areas: [],
}
const s = (id: string, start_at: string): ScreeningLd => ({
  id, title: 'The Menu', film_year: 2022, director: null, runtime_min: null, format: '35mm', series: null, description: null,
  start_at, end_at: null, theater: 'afi-silver', url: null, cost_text: null, poster_url: null, tmdb_poster: null,
})

describe('DC time', () => {
  it('finds midnight in DC in winter and in summer', () => {
    expect(dcMidnight('2026-12-07').toISOString()).toBe('2026-12-07T05:00:00.000Z')
    expect(dcMidnight('2026-07-06').toISOString()).toBe('2026-07-06T04:00:00.000Z')
    expect(dcDayKey('2026-12-13T01:00:00Z')).toBe('2026-12-12')
  })

  it("files an 8pm show under its DC day and time, not UTC's", () => {
    const html = byDay([s('a', '2026-12-13T01:00:00Z'), s('b', '2026-12-12T17:30:00Z')], reg)
    expect(html).toContain('Saturday, December 12')
    expect(html).not.toContain('Sunday, December 13')
    expect(html.indexOf('12:30pm')).toBeLessThan(html.indexOf('8pm'))
    expect(html).toContain('<a href="/screening/a" class="underline text-cream">The Menu (2022)</a> · AFI Silver · 35mm')
  })
})
