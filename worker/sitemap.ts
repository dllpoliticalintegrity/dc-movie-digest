import type { SeoRegistry } from '../src/lib/seo'
import type { ScreeningStub } from './supabase'
import { escapeHtml } from './html'

export type SitemapUrl = { loc: string }

/**
 * Pages that are always there, then every theater and area, then the upcoming
 * screenings. Addresses only: Google ignores <changefreq> and <priority>, and
 * trusts <lastmod> only when it is accurate, which updated_at is not (every
 * import rewrites it).
 */
export function sitemapUrls(reg: SeoRegistry, screenings: ScreeningStub[]): SitemapUrl[] {
  const site = reg.site.url.replace(/\/+$/, '')
  const at = (path: string) => `${site}${path}`
  return [
    { loc: at('/') },
    { loc: at('/calendar') },
    { loc: at('/week') },
    { loc: at('/theaters') },
    { loc: at('/areas') },
    { loc: at('/map') },
    { loc: at('/newsletter') },
    { loc: at('/about') },
    ...reg.theaters.map(t => ({ loc: at(`/theaters/${t.slug}`) })),
    ...reg.areas.map(a => ({ loc: at(`/areas/${a.slug}`) })),
    ...screenings.map(s => ({ loc: at(`/screening/${s.id}`) })),
  ]
}

export function renderSitemap(urls: SitemapUrl[]): string {
  const body = urls.map(u => [
    '  <url>',
    `    <loc>${escapeHtml(u.loc)}</loc>`,
    '  </url>',
  ].join('\n')).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
}
