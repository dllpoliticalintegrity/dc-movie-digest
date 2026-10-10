import type { PageMeta } from '../src/lib/seo'
import type { JsonLd } from '../src/lib/jsonld'
import { jsonLdScript } from '../src/lib/jsonld'

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** The head tags a route adds to the shell: canonical, robots, Open Graph, Twitter card, structured data. */
export function headTags(meta: PageMeta, siteName: string, jsonLd: JsonLd[] = []): string {
  const tags = [
    `<link rel="canonical" href="${escapeHtml(meta.canonical)}" />`,
    meta.noindex ? `<meta name="robots" content="noindex" />` : null,
    `<meta property="og:site_name" content="${escapeHtml(siteName)}" />`,
    `<meta property="og:type" content="${meta.type}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonical)}" />`,
    `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(meta.image)}" />`,
    ...jsonLd.map(d => `<script type="application/ld+json">${jsonLdScript(d)}</script>`),
  ]
  return tags.filter(Boolean).map(t => `    ${t}`).join('\n')
}

/**
 * The built index.html with this route's title, description and head tags in
 * place of the static ones. Plain string edits, so the same code is testable
 * in Node; the shell is small and ours.
 */
export function applyMeta(html: string, meta: PageMeta, siteName: string, jsonLd: JsonLd[] = []): string {
  const title = `<title>${escapeHtml(meta.title)}</title>`
  const description = `<meta name="description" content="${escapeHtml(meta.description)}" />`
  let out = html
  out = /<title>[\s\S]*?<\/title>/.test(out) ? out.replace(/<title>[\s\S]*?<\/title>/, title) : out.replace('</head>', `${title}\n</head>`)
  out = /<meta name="description"[^>]*>/.test(out) ? out.replace(/<meta name="description"[^>]*>/, description) : out.replace('</head>', `${description}\n</head>`)
  return out.replace('</head>', `${headTags(meta, siteName, jsonLd)}\n  </head>`)
}
