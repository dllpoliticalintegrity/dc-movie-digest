import type { PageMeta } from '../src/lib/seo'
import type { JsonLd } from '../src/lib/jsonld'
import { jsonLdScript } from '../src/lib/jsonld'

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export type SiteTags = { name: string; facebook_app_id?: string; cloudflare_analytics_token?: string }

/** The head tags a route adds to the shell: canonical, robots, Open Graph, Twitter card, structured data, analytics beacon. */
export function headTags(meta: PageMeta, site: string | SiteTags, jsonLd: JsonLd[] = []): string {
  const { name: siteName, facebook_app_id: fbAppId, cloudflare_analytics_token: cfToken } = typeof site === 'string' ? { name: site } as SiteTags : site
  const tags = [
    `<link rel="canonical" href="${escapeHtml(meta.canonical)}" />`,
    meta.noindex ? `<meta name="robots" content="noindex" />` : null,
    `<meta property="og:site_name" content="${escapeHtml(siteName)}" />`,
    fbAppId ? `<meta property="fb:app_id" content="${escapeHtml(fbAppId)}" />` : null,
    `<meta property="og:type" content="${meta.type}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonical)}" />`,
    `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
    meta.imageWidth && meta.imageHeight ? `<meta property="og:image:width" content="${meta.imageWidth}" />` : null,
    meta.imageWidth && meta.imageHeight ? `<meta property="og:image:height" content="${meta.imageHeight}" />` : null,
    /\.png(\?|$)/i.test(meta.image) ? `<meta property="og:image:type" content="image/png" />` : /\.jpe?g(\?|$)/i.test(meta.image) ? `<meta property="og:image:type" content="image/jpeg" />` : null,
    `<meta property="og:image:alt" content="${escapeHtml(meta.imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(meta.image)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(meta.imageAlt)}" />`,
    ...jsonLd.map(d => `<script type="application/ld+json">${jsonLdScript(d)}</script>`),
    cfToken ? cloudflareBeacon(cfToken) : null,
  ]
  return tags.filter(Boolean).map(t => `    ${t}`).join('\n')
}

/** Cloudflare Web Analytics' beacon, as the dashboard's JS snippet writes it (a module script, so it never blocks rendering). */
export function cloudflareBeacon(token: string): string {
  return `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon="${escapeHtml(JSON.stringify({ token }))}"></script>`
}

/**
 * The built index.html with this route's title, description and head tags in
 * place of the static ones. Plain string edits, so the same code is testable
 * in Node; the shell is small and ours.
 */
export function applyMeta(html: string, meta: PageMeta, site: string | SiteTags, jsonLd: JsonLd[] = []): string {
  const title = `<title>${escapeHtml(meta.title)}</title>`
  const description = `<meta name="description" content="${escapeHtml(meta.description)}" />`
  // drop the shell's own preview tags (index.html carries fallbacks for when the Worker is not in front)
  let out = html
    .replace(/[ \t]*<!--[^>]*Link previews[^>]*-->\n?/g, '')
    .replace(/[ \t]*<meta (?:property="og:|name="twitter:)[^>]*>\n?/g, '')
    .replace(/[ \t]*<link rel="canonical"[^>]*>\n?/g, '')
  out = /<title>[\s\S]*?<\/title>/.test(out) ? out.replace(/<title>[\s\S]*?<\/title>/, title) : out.replace('</head>', `${title}\n</head>`)
  out = /<meta name="description"[^>]*>/.test(out) ? out.replace(/<meta name="description"[^>]*>/, description) : out.replace('</head>', `${description}\n</head>`)
  return out.replace('</head>', `${headTags(meta, site, jsonLd)}\n  </head>`)
}

/**
 * The shell with `body` inside its empty <div id="root">: the page's own
 * text and links for crawlers that do not run the app. The app's
 * createRoot().render() replaces it. A shell without that exact div is left as is.
 */
export function applyBody(html: string, body: string): string {
  return body ? html.replace('<div id="root"></div>', () => `<div id="root">${body}</div>`) : html
}
