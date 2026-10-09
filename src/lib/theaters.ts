import { abbrev } from './abbrev'
// @ts-expect-error — yaml plugin transforms the import to JSON at build time
import theatersYaml from '../../scripts/theaters.yaml'
// @ts-expect-error — yaml plugin transforms the import to JSON at build time
import areasYaml from '../../scripts/areas.yaml'
// @ts-expect-error — yaml plugin transforms the import to JSON at build time
import sourcesYaml from '../../scripts/sources.yaml'

export type Theater = {
  slug: string
  name: string
  short_name: string
  /** very short label for calendar cells, e.g. "AFI", "AlamoCC" */
  code?: string
  address: string
  /** WGS84 coordinates, filled by scripts/geocode_theaters.py */
  lat?: number
  lng?: number
  neighborhood: string
  area: string
  url: string
  kind: 'indoor' | 'outdoor'
  source: string | null
  enabled: boolean
  notes?: string
}

export type Area = {
  slug: string
  name: string
  blurb?: string
}

export type SourceMeta = {
  key: string
  name: string
  url: string
  schedule: string
  module: string
  enabled: boolean
}

export const AREAS: Area[] = areasYaml as Area[]
export const SOURCES: SourceMeta[] = (sourcesYaml as SourceMeta[]).filter(s => s.enabled)

const enabledSources = new Set(SOURCES.map(s => s.key))

/** Theaters shown on the site: flagged enabled and backed by an enabled scraper. */
export const THEATERS: Theater[] = (theatersYaml as Theater[])
  .filter(t => t.enabled && t.source && enabledSources.has(t.source))
  .sort((a, b) => a.short_name.localeCompare(b.short_name))

/** Every theater in the registry, including ones without a scraper yet. */
export const ALL_THEATERS: Theater[] = theatersYaml as Theater[]

const bySlug = new Map(ALL_THEATERS.map(t => [t.slug, t]))

export function theaterBySlug(slug: string): Theater | undefined {
  return bySlug.get(slug)
}

export function theaterName(slug: string, short = true): string {
  const t = bySlug.get(slug)
  if (!t) return slug
  return short ? t.short_name : t.name
}

/** Shortest label for a theater, for calendar cells: the registry code, else an abbreviation of the short name. */
export function theaterCode(slug: string): string {
  const t = bySlug.get(slug)
  if (!t) return slug
  return t.code ?? abbrev(t.short_name)
}

export function areaBySlug(slug: string): Area | undefined {
  return AREAS.find(a => a.slug === slug)
}

export function theatersInArea(areaSlug: string): Theater[] {
  return THEATERS.filter(t => t.area === areaSlug)
}
