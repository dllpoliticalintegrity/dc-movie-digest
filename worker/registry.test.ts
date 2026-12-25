import { describe, it, expect } from 'vitest'
import { REGISTRY, buildRegistry } from './registry'
import { THEATERS, AREAS } from '../src/lib/theaters'
import { SITE } from '../src/lib/site'

describe('worker registry', () => {
  it('matches what the frontend bundles from the same YAML', () => {
    expect(REGISTRY.site).toEqual({ name: SITE.name, url: SITE.url, tagline: SITE.tagline, alternate_names: SITE.alternate_names, profiles: SITE.profiles, facebook_app_id: undefined, cloudflare_analytics_token: SITE.cloudflare_analytics_token || undefined })
    expect(REGISTRY.theaters.map(t => t.slug)).toEqual(THEATERS.map(t => t.slug))
    expect(REGISTRY.areas.map(a => a.slug)).toEqual(AREAS.map(a => a.slug))
    expect(REGISTRY.theaters.find(t => t.slug === 'afi-silver')?.name).toBe('AFI Silver Theatre and Cultural Center')
  })

  it('parses YAML text as the Worker bundle sees it, and drops theaters without an enabled scraper', () => {
    const reg = buildRegistry(
      { name: 'X', url: 'https://x.org', tagline: 't' },
      [
        { slug: 'b', name: 'B', short_name: 'B', address: '', neighborhood: '', area: 'a', url: '', enabled: true, source: 'live' },
        { slug: 'a', name: 'A', short_name: 'A', address: '', neighborhood: '', area: 'a', url: '', enabled: true, source: 'live' },
        { slug: 'off', name: 'Off', short_name: 'Off', address: '', neighborhood: '', area: 'a', url: '', enabled: false, source: 'live' },
        { slug: 'dead', name: 'Dead', short_name: 'Dead', address: '', neighborhood: '', area: 'a', url: '', enabled: true, source: 'dead' },
        { slug: 'none', name: 'None', short_name: 'None', address: '', neighborhood: '', area: 'a', url: '', enabled: true, source: null },
      ],
      [{ slug: 'a', name: 'A' }],
      [{ key: 'live', enabled: true }, { key: 'dead', enabled: false }],
    )
    expect(reg.theaters.map(t => t.slug)).toEqual(['a', 'b'])
  })
})
