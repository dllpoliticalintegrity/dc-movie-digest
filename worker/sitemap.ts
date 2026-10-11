import type { SeoRegistry } from '../src/lib/seo'
import type { ScreeningStub } from './supabase'
import { escapeHtml } from './html'

export type SitemapUrl = { loc: string; lastmod?: string; changefreq?: string; priority?: string }

/** Pages that are always there, then every theater and area, then the upcoming screenings. */
export function sitemapUrls(reg: SeoRegistry, screenings: ScreeningStub[]): SitemapUrl[] {
  const site = reg.site.url.replace(/\/+$/, '')
  const at = (path: string) => `${site}${path}`
  return [
    { loc: at('/'), changefreq: 'daily', priority: '1.0' },
    { loc: at('/calendar'), changefreq: 'daily', priority: '0.9' },
    { loc: at('/week'), changefreq: 'daily', priority: '0.9' },
    { loc: at('/theaters'), changefreq: 'weekly', priority: '0.7' },
    { loc: at('/areas'), changefreq: 'weekly', priority: '0.6' },
    { loc: at('/map'), changefreq: 'monthly', priority: '0.4' },
    { loc: at('/newsletter'), changefreq: 'monthly', priority: '0.5' },
    { loc: at('/about'), changefreq: 'monthly', priority: '0.3' },
    ...reg.theaters.map(t => ({ loc: at(`/theaters/${t.slug}`), changefreq: 'daily', priority: '0.8' })),
    ...reg.areas.map(a => ({ loc: at(`/areas/${a.slug}`), changefreq: 'daily', priority: '0.6' })),
    ...screenings.map(s => ({ loc: at(`/screening/${s.id}`), lastmod: s.updated_at.slice(0, 10), changefreq: 'weekly', priority: '0.5' })),
  ]
}

export function renderSitemap(urls: SitemapUrl[]): string {
  const body = urls.map(u => [
    '  <url>',
    `    <loc>${escapeHtml(u.loc)}</loc>`,
    u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>` : null,
    u.changefreq ? `    <changefreq>${u.changefreq}</changefreq>` : null,
    u.priority ? `    <priority>${u.priority}</priority>` : null,
    '  </url>',
  ].filter(Boolean).join('\n')).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
}
