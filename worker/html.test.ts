import { describe, it, expect } from 'vitest'
import { applyMeta, headTags, escapeHtml } from './html'
import type { PageMeta } from '../src/lib/seo'

const shell = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="description" content="Generic." />
    <title>Da MoVies</title>
    <script type="module" src="/assets/index-abc.js"></script>
  </head>
  <body><div id="root"></div></body>
</html>`

const meta: PageMeta = {
  title: 'Tom & Jerry at AFI Silver | Da MoVies',
  description: 'A "cartoon" <double> feature.',
  canonical: 'https://damovies.org/screening/e1',
  image: 'https://damovies.org/og.png',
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
