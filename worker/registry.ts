import { load } from 'js-yaml'
import type { SeoArea, SeoRegistry, SeoSite, SeoTheater } from '../src/lib/seo'
import siteYaml from '../scripts/site.yaml'
import theatersYaml from '../scripts/theaters.yaml'
import areasYaml from '../scripts/areas.yaml'
import sourcesYaml from '../scripts/sources.yaml'

type TheaterEntry = SeoTheater & { enabled: boolean; source: string | null }
type SourceEntry = { key: string; enabled: boolean }

/** Wrangler bundles the YAML as text; Vite (and so Vitest) as the parsed object. */
const parse = <T>(doc: unknown): T => (typeof doc === 'string' ? (load(doc) as T) : (doc as T))

/** Same selection as the frontend's THEATERS: flagged enabled and backed by an enabled scraper. */
export function buildRegistry(site: SeoSite, theaters: TheaterEntry[], areas: SeoArea[], sources: SourceEntry[]): SeoRegistry {
  const live = new Set(sources.filter(s => s.enabled).map(s => s.key))
  return {
    site: {
      name: site.name,
      url: site.url,
      tagline: site.tagline,
      alternate_names: site.alternate_names,
      profiles: site.profiles,
      facebook_app_id: (site.facebook_app_id ?? '').trim() || undefined,
      cloudflare_analytics_token: (site.cloudflare_analytics_token ?? '').trim() || undefined,
    },
    theaters: theaters
      .filter(t => t.enabled && t.source && live.has(t.source))
      .sort((a, b) => a.short_name.localeCompare(b.short_name)),
    areas,
  }
}

export const REGISTRY: SeoRegistry = buildRegistry(
  parse<SeoSite>(siteYaml),
  parse<TheaterEntry[]>(theatersYaml),
  parse<SeoArea[]>(areasYaml),
  parse<SourceEntry[]>(sourcesYaml),
)

/** The enabled showtime sources, as the About page lists them. */
export const SOURCES: Array<{ name: string; url: string }> = parse<Array<SourceEntry & { name: string; url: string }>>(sourcesYaml)
  .filter(s => s.enabled)
  .map(({ name, url }) => ({ name, url }))
