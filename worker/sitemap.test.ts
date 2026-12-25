import { describe, it, expect } from 'vitest'
import { sitemapUrls, renderSitemap } from './sitemap'
import type { SeoRegistry } from '../src/lib/seo'

const reg: SeoRegistry = {
  site: { name: 'Da MoVies', url: 'https://damovies.org/', tagline: '' },
  theaters: [{ slug: 'afi-silver', name: 'AFI', short_name: 'AFI', address: '', neighborhood: '', area: 'a', url: '' }],
  areas: [{ slug: 'a', name: 'A' }],
}

describe('sitemap', () => {
  it('lists the fixed pages, every theater and area, then the screenings', () => {
    const urls = sitemapUrls(reg, [{ id: 'e1' }])
    expect(urls.map(u => u.loc)).toEqual([
      'https://damovies.org/', 'https://damovies.org/calendar', 'https://damovies.org/week', 'https://damovies.org/theaters',
      'https://damovies.org/areas', 'https://damovies.org/map', 'https://damovies.org/newsletter', 'https://damovies.org/about',
      'https://damovies.org/theaters/afi-silver', 'https://damovies.org/areas/a', 'https://damovies.org/screening/e1',
    ])
  })

  it('renders valid sitemap XML', () => {
    const xml = renderSitemap([{ loc: 'https://damovies.org/a?b=1&c=2' }, { loc: 'https://damovies.org/b' }])
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')).toBe(true)
    expect(xml).toContain('<url>\n    <loc>https://damovies.org/a?b=1&amp;c=2</loc>\n  </url>')
    expect(xml).toContain('<url>\n    <loc>https://damovies.org/b</loc>\n  </url>')
    expect(xml.trim().endsWith('</urlset>')).toBe(true)
  })
})
