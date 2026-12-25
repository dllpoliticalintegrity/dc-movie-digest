import { describe, it, expect } from 'vitest'
import { byDay, byFilm } from './body'
import type { SeoRegistry } from '../src/lib/seo'
import type { ScreeningLd } from './supabase'

const reg: SeoRegistry = {
  site: { name: 'Da MoVies', url: 'https://damovies.org', tagline: 't' },
  theaters: [{ slug: 'afi-silver', name: 'AFI Silver Theatre', short_name: 'AFI Silver', address: '', neighborhood: '', area: 'a', url: '' }],
  areas: [],
}
const s = (id: string, start_at: string): ScreeningLd => ({
  id, title: 'The Menu', film_year: 2022, director: null, runtime_min: null, format: '35mm', series: null, description: null,
  start_at, end_at: null, theater: 'afi-silver', url: null, cost_text: null, poster_url: null, tmdb_poster: null, tmdb_id: null,
})

describe('DC time', () => {
  it("files an 8pm show under its DC day and time, not UTC's", () => {
    const html = byDay([s('a', '2026-12-13T01:00:00Z'), s('b', '2026-12-12T17:30:00Z')], reg)
    expect(html).toContain('Saturday, December 12')
    expect(html).not.toContain('Sunday, December 13')
    expect(html.indexOf('12:30pm')).toBeLessThan(html.indexOf('8pm'))
    expect(html).toContain('<a href="/screening/a" class="underline text-marquee">8pm</a> · <a href="/films/the-menu-2022" class="underline text-cream">The Menu (2022)</a> · AFI Silver · 35mm')
  })
})

describe('links to films and screenings', () => {
  const run = ['a', 'b', 'c', 'd'].map((id, i) => s(id, `2026-12-1${i}T23:00:00Z`))

  it('links the showtimes of a film with only a few, and just the film otherwise', () => {
    expect(byDay(run.slice(0, 3), reg)).toContain('/screening/a')
    const html = byDay(run, reg)
    expect(html).not.toContain('/screening/')
    expect(html).toContain('6pm · <a href="/films/the-menu-2022"')
  })

  it('links the screening when the title makes no address', () => {
    const [untitled] = run.map(r => ({ ...r, title: '千と千尋' }))
    expect(byFilm([untitled], reg)).toContain('<a href="/screening/a"')
    expect(byDay([untitled], reg)).toContain('6pm · <a href="/screening/a"')
  })

  it('stops the day list at `max`', () => {
    expect(byDay(run, reg, { max: 2 }).match(/<li>/g)).toHaveLength(2)
  })
})
