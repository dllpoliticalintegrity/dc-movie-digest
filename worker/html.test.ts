import { describe, it, expect } from 'vitest'
import { applyBody, applyMeta, headTags, escapeHtml } from './html'
import type { PageMeta } from '../src/lib/seo'

const shell = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="description" content="Generic." />
    <title>Da MoVies</title>
    <!-- Link previews: the Worker replaces these per page -->
    <meta property="og:title" content="Generic title" />
    <meta property="og:image" content="https://damovies.org/og.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <script type="module" src="/assets/index-abc.js"></script>
  </head>
  <body><div id="root"></div></body>
</html>`

const meta: PageMeta = {
  title: 'Tom & Jerry at AFI Silver | Da MoVies',
  description: 'A "cartoon" <double> feature.',
  canonical: 'https://damovies.org/screening/e1',
  image: 'https://damovies.org/og.png',
  imageAlt: 'Da MoVies logo',
  imageWidth: 1200,
  imageHeight: 630,
  type: 'article',
  status: 200,
}

describe('applyMeta', () => {
  it('replaces the title and description and adds canonical, Open Graph, Twitter and JSON-LD tags', () => {
    const out = applyMeta(shell, meta, 'Da MoVies', [{ '@type': 'Thing', name: 'x' }])
    expect(out).toContain('<title>Tom &amp; Jerry at AFI Silver | Da MoVies</title>')
    expect(out).not.toContain('<title>Da MoVies</title>')
    expect(out).toContain('<meta name="description" content="A &quot;cartoon&quot; &lt;double&gt; feature." />')
    expect(out).not.toContain('Generic.')
    expect(out).toContain('<link rel="canonical" href="https://damovies.org/screening/e1" />')
    expect(out).toContain('<meta property="og:type" content="article" />')
    expect(out).toContain('<meta property="og:title" content="Tom &amp; Jerry at AFI Silver | Da MoVies" />')
    expect(out).toContain('<meta property="og:image" content="https://damovies.org/og.png" />')
    expect(out).toContain('<meta property="og:image:width" content="1200" />')
    expect(out).toContain('<meta property="og:image:height" content="630" />')
    expect(out).toContain('<meta property="og:image:type" content="image/png" />')
    expect(out).toContain('<meta property="og:image:alt" content="Da MoVies logo" />')
    expect(out).toContain('<meta name="twitter:image:alt" content="Da MoVies logo" />')
    // the shell's fallback preview tags are gone, so nothing is declared twice
    expect(out).not.toContain('Generic title')
    expect(out).not.toContain('Link previews')
    expect(out.match(/property="og:image"/g)).toHaveLength(1)
    expect(out.match(/name="twitter:card"/g)).toHaveLength(1)
    expect(out).toContain('<meta name="twitter:card" content="summary_large_image" />')
    expect(out).toContain('<script type="application/ld+json">{"@type":"Thing","name":"x"}</script>')
    expect(out).not.toContain('noindex')
    expect(out).toContain('<script type="module" src="/assets/index-abc.js"></script>')   // the app itself is untouched
    expect(out.match(/<\/head>/g)).toHaveLength(1)
  })

  it('adds a robots noindex for pages that should stay out of the index', () => {
    const out = headTags({ ...meta, noindex: true }, 'Da MoVies')
    expect(out).toContain('<meta name="robots" content="noindex" />')
  })

  it('emits fb:app_id only when the site has a Facebook App ID', () => {
    expect(headTags(meta, 'Da MoVies')).not.toContain('fb:app_id')
    expect(headTags(meta, { name: 'Da MoVies' })).not.toContain('fb:app_id')
    expect(headTags(meta, { name: 'Da MoVies', facebook_app_id: '1234567890' })).toContain('<meta property="fb:app_id" content="1234567890" />')
  })

  it('adds the Cloudflare Web Analytics beacon only when the site has a token', () => {
    expect(headTags(meta, 'Da MoVies')).not.toContain('cloudflareinsights')
    expect(headTags(meta, { name: 'Da MoVies' })).not.toContain('cloudflareinsights')
    expect(headTags(meta, { name: 'Da MoVies', cloudflare_analytics_token: 'abc123' })).toContain(
      `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon="{&quot;token&quot;:&quot;abc123&quot;}"></script>`,
    )
  })

  it('escapes a token so it cannot break out of the beacon attribute', () => {
    const out = headTags(meta, { name: 'Da MoVies', cloudflare_analytics_token: `x'><script>alert(1)</script>` })
    expect(out).not.toContain('<script>alert(1)')
    expect(out).not.toContain(`x'><`)
  })

  it('omits the image size when it is not known (a poster) and types a JPEG', () => {
    const out = headTags({ ...meta, image: 'https://image.tmdb.org/t/p/w342/x.jpg', imageWidth: undefined, imageHeight: undefined }, 'Da MoVies')
    expect(out).not.toContain('og:image:width')
    expect(out).toContain('<meta property="og:image:type" content="image/jpeg" />')
  })

  it('inserts a title and description when the shell has none', () => {
    const bare = '<html><head></head><body></body></html>'
    const out = applyMeta(bare, meta, 'Da MoVies')
    expect(out).toContain('<title>Tom &amp; Jerry at AFI Silver | Da MoVies</title>')
    expect(out).toContain('<meta name="description"')
  })

  it('escapes the four HTML specials', () => {
    expect(escapeHtml('a&b<c>"d"')).toBe('a&amp;b&lt;c&gt;&quot;d&quot;')
  })
})

describe('applyBody', () => {
  it('fills the empty root div, leaving "$" sequences alone', () => {
    expect(applyBody('<div id="root"></div>', '<p>$& costs $1</p>')).toBe('<div id="root"><p>$& costs $1</p></div>')
    expect(applyBody('<div id="root"></div>', '')).toBe('<div id="root"></div>')
  })
})
